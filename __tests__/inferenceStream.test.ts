import { fetch } from 'expo/fetch'
import { TextDecoder, TextEncoder } from 'util'

import { AppSettings } from '../lib/constants/appSettings'
import { SSEFetch } from '../lib/engine/SSEFetch'
import { Logger } from '../lib/state/Logger'
import { mmkv } from '../lib/storage/MMKV'

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }))
jest.mock('../lib/state/Logger', () => ({ Logger: { error: jest.fn(), info: jest.fn() } }))
jest.mock('../lib/storage/MMKV', () => ({ mmkv: { getBoolean: jest.fn(() => false) } }))
Object.assign(global, { TextEncoder, TextDecoder })
const encode = (text: string) => new TextEncoder().encode(text)
const values = {
    signal: new AbortController().signal,
    endpoint: 'https://example.test',
    method: 'POST' as const,
    body: '{}',
    headers: {},
}

const respond = (chunks: Uint8Array[], status = 200) => {
    const reader = {
        read: jest.fn(async () =>
            chunks.length ? { value: chunks.shift(), done: false } : { done: true }
        ),
        cancel: jest.fn(async () => {}),
    }
    jest.mocked(fetch).mockResolvedValue({
        ok: status === 200,
        status,
        body: { getReader: () => reader },
        text: async () => 'error body',
    } as unknown as Awaited<ReturnType<typeof fetch>>)
    return reader
}

beforeEach(() => {
    jest.resetAllMocks()
    jest.mocked(mmkv.getBoolean).mockReturnValue(false)
})

test('decodes UTF-8 and SSE records split at every byte', async () => {
    respond(
        Array.from(encode('data: {"text":"hello 😃"}\r\n\r\ndata: [DONE]\r\n\r\n')).map((byte) =>
            Uint8Array.of(byte)
        )
    )
    const stream = new SSEFetch()
    const output = jest.fn()
    stream.setOnEvent(output)
    await stream.start(values)
    expect(output.mock.calls).toEqual([['{"text":"hello 😃"}']])
})

test('handles multiple records, comments, multiline SSE data, and a trailing event', async () => {
    respond([
        encode(
            ': ping\r\nevent: message\r\ndata: {"a":1,\r\ndata: "b":2}\r\n\r\ndata: {"last":true}'
        ),
    ])
    const stream = new SSEFetch()
    const output: string[] = []
    stream.setOnEvent((text) => output.push(text))
    await stream.start(values)
    expect(output.map((text) => JSON.parse(text))).toEqual([{ a: 1, b: 2 }, { last: true }])
})

test('retains split NDJSON and flushes its final line without a newline', async () => {
    respond([encode('{"text":"hel'), encode('lo"}\n{"text":"last"}')])
    const stream = new SSEFetch()
    const output = jest.fn()
    stream.setOnEvent(output)
    await stream.start(values)
    expect(output.mock.calls).toEqual([['{"text":"hello"}'], ['{"text":"last"}']])
})

test('DONE ends the stream without delivering later records', async () => {
    const reader = respond([encode('data: [DONE]\n\ndata: {"ignored":true}\n\n')])
    const stream = new SSEFetch()
    const output = jest.fn()
    stream.setOnEvent(output)
    await stream.start(values)
    expect(output).not.toHaveBeenCalled()
    expect(reader.read).toHaveBeenCalledTimes(1)
    expect(reader.cancel).toHaveBeenCalledTimes(1)
})

test.each(['http', 'network', 'truncated'])(
    '%s failure reports an error and closes once',
    async (kind) => {
        if (kind === 'http') respond([], 403)
        if (kind === 'network') jest.mocked(fetch).mockRejectedValue(new Error('offline'))
        if (kind === 'truncated') respond([encode('{"text":')])
        const stream = new SSEFetch()
        const error = jest.fn()
        const close = jest.fn()
        stream.setOnError(error)
        stream.setOnClose(close)
        await stream.start(values)
        expect(error).toHaveBeenCalledTimes(1)
        expect(close).toHaveBeenCalledTimes(1)
    }
)

test('an already cancelled request never fetches and closes without an error', async () => {
    const controller = new AbortController()
    controller.abort()
    const stream = new SSEFetch()
    const error = jest.fn()
    const close = jest.fn()
    stream.setOnError(error)
    stream.setOnClose(close)
    await stream.start({ ...values, signal: controller.signal })
    expect(fetch).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
})

test('in-flight abort cancels the reader and closes without reporting a network error', async () => {
    let finishRead!: (result: { done: boolean }) => void
    const reader = {
        read: jest.fn(
            () =>
                new Promise((resolve) => {
                    finishRead = resolve
                })
        ),
        cancel: jest.fn(async () => {
            finishRead?.({ done: true })
        }),
    }
    jest.mocked(fetch).mockResolvedValue({
        ok: true,
        status: 200,
        body: { getReader: () => reader },
    } as unknown as Awaited<ReturnType<typeof fetch>>)
    const stream = new SSEFetch()
    const error = jest.fn()
    const close = jest.fn()
    stream.setOnError(error)
    stream.setOnClose(close)
    const pending = stream.start(values)
    for (let i = 0; i < 10 && !reader.read.mock.calls.length; i++) await Promise.resolve()
    expect(reader.read).toHaveBeenCalledTimes(1)
    stream.abort()
    await pending
    expect(reader.cancel).toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
})

test('logs the pretty-printed request body before fetch only when Context Debugging is enabled', async () => {
    respond([encode('data: [DONE]\n\n')])
    const payload = { model: 'gpt-4o', messages: [{ role: 'user', content: 'hello' }] }
    const stream = new SSEFetch()

    await stream.start({ ...values, body: JSON.stringify(payload) })
    expect(Logger.info).not.toHaveBeenCalled()

    jest.mocked(mmkv.getBoolean).mockImplementation((key) => key === AppSettings.PrintContext)
    respond([encode('data: [DONE]\n\n')])
    await stream.start({ ...values, body: JSON.stringify(payload) })

    expect(Logger.info).toHaveBeenCalledTimes(1)
    expect(Logger.info).toHaveBeenCalledWith(
        `Raw Request Payload (${values.endpoint}):\n${JSON.stringify(payload, null, 2)}`
    )
})

test('parses multi-line non-streaming JSON responses cleanly when stream=false', async () => {
    const prettyResponse = JSON.stringify(
        {
            id: 'chatcmpl-1',
            choices: [{ index: 0, message: { role: 'assistant', content: 'Moonlit Tower' } }],
        },
        null,
        2
    )
    respond([encode(prettyResponse.slice(0, 25)), encode(prettyResponse.slice(25))])
    const stream = new SSEFetch()
    const output: string[] = []
    const error = jest.fn()
    stream.setOnEvent((data) => output.push(data))
    stream.setOnError(error)
    await stream.start(values)

    expect(error).not.toHaveBeenCalled()
    expect(output).toHaveLength(1)
    expect(JSON.parse(output[0])).toEqual({
        id: 'chatcmpl-1',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Moonlit Tower' } }],
    })
})
