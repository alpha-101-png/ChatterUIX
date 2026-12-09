import { fetch as streamFetch } from 'expo/fetch'
import { TextDecoder, TextEncoder } from 'util'

import { AppSettings } from '../lib/constants/appSettings'
import { defaultSamplerConfig, SamplerID } from '../lib/constants/SamplerData'
import { APIBuilderParams, buildAndSendRequest } from '../lib/engine/API/APIBuilder'
import { defaultTemplates } from '../lib/engine/API/DefaultAPI'
import { logRawRequestPayload } from '../lib/engine/payloadInspector'
import { Logger, LogLevel } from '../lib/state/Logger'
import { mmkv } from '../lib/storage/MMKV'
import type { CharacterCard } from '../lib/state/characters/types'
import type { ChatMessage } from '../lib/state/chat/types'
import type { InstructType } from '../lib/state/Instructs'

const mockMMKVBooleans = new Map<string, boolean>()

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }))
jest.mock('expo-application', () => ({ nativeApplicationVersion: 'test' }))
jest.mock('i18next', () => ({ t: (key: string) => key }))
jest.mock('react-native-simple-toast', () => ({
    __esModule: true,
    default: { SHORT: 0, show: jest.fn() },
}))
jest.mock('../lib/hooks/TextFilter', () => ({
    useTextFilterStore: { getState: () => ({ sendFilteredText: true, filter: [] }) },
}))
jest.mock('../lib/state/AppMode', () => ({
    useAppModeStore: { getState: () => ({ appMode: 'remote' }) },
}))
jest.mock('../lib/state/Instructs', () => ({ defaultSystemPromptFormat: '{{system_prompt}}' }))
jest.mock('../lib/state/Macros', () => ({
    getActiveMacros: () => ({ char: 'Character', user: 'User' }),
    replaceMacros: (text: string) => text,
}))
jest.mock('../lib/engine/generation/settingsStore', () => ({
    useGenerationSettingsStore: { getState: () => ({ continuationPrompt: '' }) },
}))
jest.mock('../lib/utils/File', () => ({ readBase64Async: jest.fn() }))
jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: jest.fn((key: string) => mockMMKVBooleans.get(key)),
    },
    createMMKVStorage: () => ({
        getItem: () => null,
        setItem: jest.fn(),
        removeItem: jest.fn(),
    }),
}))

Object.assign(global, { TextEncoder, TextDecoder })

const makeMessage = (text: string, id: number, isUser = true): ChatMessage => ({
    id,
    chat_id: 1,
    is_user: isUser,
    name: isUser ? 'User' : 'Character',
    order: id,
    swipe_id: 0,
    attachments: [],
    swipes: [
        {
            id,
            entry_id: id,
            swipe: text,
            active: true,
            token_length: null,
            reset_length: null,
            timings: null,
            send_date: new Date('2026-01-01T00:00:00.000Z'),
            gen_started: new Date('2026-01-01T00:00:00.000Z'),
            gen_finished: new Date('2026-01-01T00:00:00.000Z'),
        },
    ],
})

const makeParams = (templateName: string, messages: ChatMessage[]): APIBuilderParams => {
    const template = JSON.parse(
        JSON.stringify(defaultTemplates.find((item) => item.name === templateName))
    )
    return {
        apiConfig: template,
        apiValues: {
            ...template.defaultValues,
            configName: template.name,
            key: 'secret-key',
            model: template.features.multipleModels
                ? [{ name: 'horde-model' }]
                : { id: 'test-model' },
            customFields: 'extra_param = "custom-value"',
        },
        samplers: {
            ...defaultSamplerConfig,
            [SamplerID.TEMPERATURE]: 0.8,
            [SamplerID.GENERATED_LENGTH]: 256,
        },
        character: { name: 'Character', description: 'Character bio' } as CharacterCard,
        user: { name: 'User', description: 'User bio' } as CharacterCard,
        instruct: {
            system_prompt_format: '{{system_prompt}}',
            system_prompt: 'System instruction',
            timestamp: false,
            names: false,
            hide_think_tags: false,
        } as InstructType,
        messages,
        maxLength: 4096,
        tokenizer: async (text) => text.length,
        chatTokenizer: async (entry) => entry.swipes[0].swipe.length,
        cache: {
            characterCounts: {
                descriptionTokens: 13,
                personalityTokens: 0,
                scenarioTokens: 0,
                exampleTokens: 0,
                otherParticipantName: 'User',
            },
            userCounts: {
                descriptionTokens: 8,
                personalityTokens: 0,
                scenarioTokens: 0,
                exampleTokens: 0,
                otherParticipantName: 'Character',
            },
            instructCache: {
                characterName: 'Character',
                userName: 'User',
                system_prompt_length: 18,
                system_prefix_length: 0,
                system_suffix_length: 0,
                input_prefix_length: 0,
                input_suffix_length: 0,
                output_prefix_length: 0,
                output_suffix_length: 0,
                last_output_prefix_length: 0,
                user_alignment_message_length: 0,
            },
        },
        signal: new AbortController().signal,
        stopSequence: ['STOP'],
        onData: jest.fn(),
        onEnd: jest.fn(),
        stopGenerating: jest.fn(),
    }
}

const mockStreamOk = () => {
    const bytes = new TextEncoder().encode('data: [DONE]\n\n')
    let sent = false
    jest.mocked(streamFetch).mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => '',
        body: {
            getReader: () => ({
                read: async () =>
                    sent ? { done: true } : ((sent = true), { value: bytes, done: false }),
                cancel: async () => {},
            }),
        },
    } as unknown as Awaited<ReturnType<typeof streamFetch>>)
}

beforeEach(() => {
    mockMMKVBooleans.clear()
    jest.clearAllMocks()
    Logger.useLoggerStore.getState().flushLogs()
})

test('skips JSON parsing, stringification, console.log, and log store writes when Context Debugging is disabled', () => {
    const parseSpy = jest.spyOn(JSON, 'parse')
    const stringifySpy = jest.spyOn(JSON, 'stringify')
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {})

    try {
        logRawRequestPayload('https://api.openai.com/v1/chat/completions', '{"messages":[]}')
        expect(mmkv.getBoolean).toHaveBeenCalledWith(AppSettings.PrintContext)
        expect(parseSpy).not.toHaveBeenCalled()
        expect(stringifySpy).not.toHaveBeenCalled()
        expect(consoleSpy).not.toHaveBeenCalled()
        expect(Logger.useLoggerStore.getState().logs).toHaveLength(0)
    } finally {
        parseSpy.mockRestore()
        stringifySpy.mockRestore()
        consoleSpy.mockRestore()
    }
})

test('logs full untruncated pretty JSON to console.log and Logger.useLoggerStore when Context Debugging is enabled', () => {
    mockMMKVBooleans.set(AppSettings.PrintContext, true)
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    const largeMessages = Array.from({ length: 60 }, (_, index) => ({
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `Message #${index} ` + 'x'.repeat(180),
    }))
    const requestBody = {
        model: 'gpt-4o',
        temperature: 0.7,
        messages: largeMessages,
        extra_param: true,
    }
    const expectedFormatted = JSON.stringify(requestBody, null, 2)

    try {
        logRawRequestPayload(
            'https://api.openai.com/v1/chat/completions',
            JSON.stringify(requestBody)
        )

        expect(consoleSpy).toHaveBeenCalledTimes(1)
        expect(consoleSpy.mock.calls[0][0]).toContain(expectedFormatted)

        const logs = Logger.useLoggerStore.getState().logs
        expect(logs).toHaveLength(1)
        expect(logs[0].level).toBe(LogLevel.INFO)
        expect(logs[0].message).toContain(expectedFormatted)
        expect(logs[0].message).toContain('Message #59')
    } finally {
        consoleSpy.mockRestore()
    }
})

test('falls back to raw string logging when custom payload is not valid JSON', () => {
    mockMMKVBooleans.set(AppSettings.PrintContext, true)
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    try {
        logRawRequestPayload('https://custom.example/complete', 'raw-non-json-body')
        expect(consoleSpy).toHaveBeenCalledTimes(1)
        expect(consoleSpy.mock.calls[0][0]).toContain('raw-non-json-body')
        expect(Logger.useLoggerStore.getState().logs[0].message).toContain('raw-non-json-body')
    } finally {
        consoleSpy.mockRestore()
    }
})

test.each([
    { name: 'OpenAI', checkKey: 'messages' },
    { name: 'Open Router', checkKey: 'messages' },
    { name: 'Claude', checkKey: 'system' },
    { name: 'Google AI Studio', checkKey: 'messages' },
])(
    'logs complete requestBody right before fetch() for $name when Context Debugging is enabled',
    async ({ name, checkKey }) => {
        mockMMKVBooleans.set(AppSettings.PrintContext, true)
        mockStreamOk()
        const callOrder: string[] = []
        const consoleSpy = jest.spyOn(console, 'log').mockImplementation((msg: string) => {
            if (typeof msg === 'string' && msg.includes('Raw Request Payload')) {
                callOrder.push('log')
            }
        })
        jest.mocked(streamFetch).mockImplementationOnce(async () => {
            callOrder.push('fetch')
            return {
                ok: true,
                status: 200,
                text: async () => '',
                body: {
                    getReader: () => ({
                        read: async () => ({ done: true }),
                        cancel: async () => {},
                    }),
                },
            } as unknown as Awaited<ReturnType<typeof streamFetch>>
        })

        try {
            const params = makeParams(name, [makeMessage('Hello world', 1)])
            await buildAndSendRequest(params).done

            expect(callOrder).toEqual(['log', 'fetch'])
            const sentBody = JSON.parse(
                (jest.mocked(streamFetch).mock.calls[0][1] as { body: string }).body
            )
            const expectedPretty = JSON.stringify(sentBody, null, 2)
            expect(sentBody).toHaveProperty(checkKey)
            expect(sentBody).toHaveProperty('extra_param', 'custom-value')

            const payloadLog = Logger.useLoggerStore
                .getState()
                .logs.find((entry) => entry.message.includes('Raw Request Payload'))
            expect(payloadLog).toBeDefined()
            expect(payloadLog!.message).toContain(params.apiValues.endpoint)
            expect(payloadLog!.message).toContain(expectedPretty)
        } finally {
            consoleSpy.mockRestore()
        }
    }
)

test('logs exact stripped payload when sampler toggles disable parameters', async () => {
    mockMMKVBooleans.set(AppSettings.PrintContext, true)
    mockStreamOk()
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    try {
        const params = makeParams('Open Router', [makeMessage('Hello world', 1)])
        params.samplers = {
            ...params.samplers,
            [SamplerID.PRESENCE_PENALTY]: 0.5,
            [SamplerID.FREQUENCY_PENALTY]: 0.3,
            enabledSamplers: {
                [SamplerID.TOP_K]: false,
                [SamplerID.REPETITION_PENALTY]: false,
                [SamplerID.TEMPERATURE]: false,
                [SamplerID.PRESENCE_PENALTY]: false,
            },
        }
        await buildAndSendRequest(params).done

        const sentBody = JSON.parse(
            (jest.mocked(streamFetch).mock.calls[0][1] as { body: string }).body
        )
        expect(sentBody).not.toHaveProperty('top_k')
        expect(sentBody).not.toHaveProperty('repetition_penalty')
        expect(sentBody).not.toHaveProperty('temperature')
        expect(sentBody).not.toHaveProperty('presence_penalty')
        expect(sentBody).toHaveProperty('frequency_penalty', 0.3)

        const payloadLog = Logger.useLoggerStore
            .getState()
            .logs.find((entry) => entry.message.includes('Raw Request Payload'))
        expect(payloadLog).toBeDefined()
        expect(payloadLog!.message).toContain(JSON.stringify(sentBody, null, 2))
    } finally {
        consoleSpy.mockRestore()
    }
})

test('logs exact JSON customFields override on standard turns and isolated title payload on title-generation turns', async () => {
    mockMMKVBooleans.set(AppSettings.PrintContext, true)
    mockStreamOk()
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    try {
        const chatParams = makeParams('Open Router', [
            makeMessage('<think>prior</think> * waves * Hi', 1, false),
            makeMessage('Hello', 2, true),
        ])
        chatParams.apiValues.customFields = JSON.stringify({
            temperature: 0.42,
            reasoning: { effort: 'low' },
            custom_flag: true,
        })
        await buildAndSendRequest(chatParams).done

        const standardBody = JSON.parse(
            (jest.mocked(streamFetch).mock.calls[0][1] as { body: string }).body
        )
        expect(standardBody).toMatchObject({
            temperature: 0.42,
            reasoning: { effort: 'low' },
            custom_flag: true,
        })
        expect(standardBody.messages).toEqual([
            { role: 'system', content: 'System instruction' },
            { role: 'assistant', content: '*waves* Hi' },
            { role: 'user', content: 'Hello' },
        ])

        Logger.useLoggerStore.getState().flushLogs()
        mockStreamOk()
        const titleParams = makeParams('Open Router', [makeMessage('Hello', 2, true)])
        titleParams.instruct.system_prompt = ''
        titleParams.apiValues.customFields = JSON.stringify({
            temperature: 0.99,
            custom_flag: true,
        })
        await buildAndSendRequest({ ...titleParams, isTitleGeneration: true }).done

        const titleBody = JSON.parse(
            (jest.mocked(streamFetch).mock.calls[1][1] as { body: string }).body
        )
        expect(titleBody).toEqual({
            model: 'test-model',
            messages: [{ role: 'user', content: 'Hello' }],
            temperature: 0.3,
            max_tokens: 32,
            stream: false,
            reasoning: { enabled: false },
        })
        const titleLog = Logger.useLoggerStore
            .getState()
            .logs.find((entry) => entry.message.includes('Raw Request Payload'))
        expect(titleLog).toBeDefined()
        expect(titleLog!.message).toContain(JSON.stringify(titleBody, null, 2))
    } finally {
        consoleSpy.mockRestore()
    }
})
