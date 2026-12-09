import { defaultSamplerConfig, SamplerID } from '../lib/constants/SamplerData'
import type { APIConfiguration, APIValues } from '../lib/engine/API/APIBuilder.types'
import { defaultTemplates } from '../lib/engine/API/DefaultAPI'
import { buildRequest } from '../lib/engine/API/RequestBuilder'
import type { InstructType } from '../lib/state/Instructs'

const config = (): APIConfiguration => JSON.parse(JSON.stringify(defaultTemplates[0]))
const values: APIValues = {
    ...defaultTemplates[0].defaultValues,
    configName: 'OpenAI',
    model: { id: 'test-model' },
}
const samplers = {
    ...defaultSamplerConfig,
    [SamplerID.TEMPERATURE]: 0.75,
    [SamplerID.GENERATED_LENGTH]: 128,
}
const request = (apiConfig: APIConfiguration, overrides = samplers) =>
    buildRequest({
        apiConfig,
        apiValues: values,
        samplers: overrides,
        instruct: {} as InstructType,
        prompt: 'hello {{model}}',
        stopSequence: ['END'],
    })

test('float samplers are included and only ignoreIf values are omitted', async () => {
    const template = config()
    template.request.samplerFields = [
        { samplerID: SamplerID.TEMPERATURE, externalName: 'temperature' },
    ]
    expect(await request(template)).toMatchObject({ temperature: 0.75 })
    expect(await request(template, { ...samplers, [SamplerID.TEMPERATURE]: 0 })).not.toHaveProperty(
        'temperature'
    )
})

test('removeSeedifNegative retains positive and zero seeds', async () => {
    const template = config()
    template.request.removeSeedifNegative = true
    template.request.samplerFields = [{ samplerID: SamplerID.SEED, externalName: 'seed' }]
    expect(await request(template, { ...samplers, [SamplerID.SEED]: 42 })).toMatchObject({
        seed: 42,
    })
    expect(await request(template, { ...samplers, [SamplerID.SEED]: 0 })).toMatchObject({ seed: 0 })
    expect(await request(template, { ...samplers, [SamplerID.SEED]: -1 })).not.toHaveProperty(
        'seed'
    )
})

test('custom payload substitutes the supplied snapshot in one pass', async () => {
    const template = config()
    template.request.samplerFields = [
        { samplerID: SamplerID.TEMPERATURE, externalName: 'temperature' },
    ]
    template.payload = {
        type: 'custom',
        customPayload: '{{generated_length}}|{{temp}}|{{stop}}|{{prompt}}|{{model}}|{{unknown}}',
    }
    expect(await request(template)).toBe('128|0.75|["END"]|hello {{model}}|test-model|{{unknown}}')
})

test('the configured context-length field is retained unless removeLength is enabled', async () => {
    const template = config()
    template.request.samplerFields = [
        { samplerID: SamplerID.CONTEXT_LENGTH, externalName: 'context_size' },
    ]
    template.request.removeLength = false
    expect(await request(template)).toMatchObject({
        context_size: samplers[SamplerID.CONTEXT_LENGTH],
    })
    template.request.removeLength = true
    expect(await request(template)).not.toHaveProperty('context_size')
})

test('Claude receives the assembled system prompt including card content', async () => {
    const template = config()
    template.payload = { type: 'claude' }
    const result = await buildRequest({
        apiConfig: template,
        apiValues: values,
        samplers,
        instruct: { system_prompt: 'base instruction' } as InstructType,
        prompt: [
            { role: 'system', content: 'base instruction plus character and user descriptions' },
            { role: 'user', content: 'hello' },
        ],
        stopSequence: [],
    })
    expect(result).toMatchObject({
        system: 'base instruction plus character and user descriptions',
        messages: [{ role: 'user', content: 'hello' }],
    })
})

test.each([
    { limit: 5, count: 5 },
    { limit: undefined, count: 7 },
    { limit: 0, count: 0 },
])(
    'request payload applies stopSequenceLimit=$limit for every generation flow',
    async ({ limit, count }) => {
        const template = config()
        template.request.stopSequenceLimit = limit
        const stops = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
        const result = await buildRequest({
            apiConfig: template,
            apiValues: values,
            samplers,
            instruct: {} as InstructType,
            prompt: 'summarize this history',
            stopSequence: stops,
        })
        expect(result).toHaveProperty(template.request.stopKey, stops.slice(0, count))
        expect(stops).toHaveLength(7)
    }
)

test('custom payload stop macros also respect the provider limit', async () => {
    const template = config()
    template.request.stopSequenceLimit = 2
    template.payload = { type: 'custom', customPayload: '{"stop": {{stop}}}' }
    const result = await buildRequest({
        apiConfig: template,
        apiValues: values,
        samplers,
        instruct: {} as InstructType,
        prompt: 'summary',
        stopSequence: ['a', 'b', 'c'],
    })
    expect(JSON.parse(result as string)).toEqual({ stop: ['a', 'b'] })
})

test('OpenAI-compatible and OpenRouter include top_k and repetition_penalty when enabled and omit disabled samplers', async () => {
    const openRouter = JSON.parse(
        JSON.stringify(defaultTemplates.find((item) => item.name === 'Open Router'))
    ) as APIConfiguration
    const chatCompletions = JSON.parse(
        JSON.stringify(defaultTemplates.find((item) => item.name === 'Chat Completions'))
    ) as APIConfiguration

    const enabledPayload = (await request(openRouter)) as Record<string, unknown>
    expect(enabledPayload).toMatchObject({
        top_k: 40,
        repetition_penalty: 1.1,
        temperature: 0.75,
    })

    const chatPayload = (await request(chatCompletions)) as Record<string, unknown>
    expect(chatPayload).toMatchObject({
        top_k: 40,
        repetition_penalty: 1.1,
        temperature: 0.75,
    })

    const disabledPayload = (await request(chatCompletions, {
        ...samplers,
        [SamplerID.PRESENCE_PENALTY]: 0.5,
        [SamplerID.FREQUENCY_PENALTY]: 0.4,
        enabledSamplers: {
            [SamplerID.TOP_K]: false,
            [SamplerID.REPETITION_PENALTY]: false,
            [SamplerID.TEMPERATURE]: false,
            [SamplerID.PRESENCE_PENALTY]: false,
        },
    })) as Record<string, unknown>

    expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'top_k')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'repetition_penalty')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'temperature')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'presence_penalty')).toBe(false)
    expect(disabledPayload).toMatchObject({ frequency_penalty: 0.4 })
})

test('Anthropic includes top_k when enabled, omits it when disabled, and omits repetition_penalty', async () => {
    const claude = JSON.parse(
        JSON.stringify(defaultTemplates.find((item) => item.name === 'Claude'))
    ) as APIConfiguration
    claude.request.samplerFields.push({
        externalName: 'repetition_penalty',
        samplerID: SamplerID.REPETITION_PENALTY,
    })

    const enabledPayload = (await buildRequest({
        apiConfig: claude,
        apiValues: values,
        samplers,
        instruct: { system_prompt: 'sys' } as InstructType,
        prompt: [{ role: 'user', content: 'hi' }],
        stopSequence: [],
    })) as Record<string, unknown>
    expect(enabledPayload).toMatchObject({ top_k: 40, temperature: 0.75 })
    expect(Object.prototype.hasOwnProperty.call(enabledPayload, 'repetition_penalty')).toBe(false)

    const disabledPayload = (await buildRequest({
        apiConfig: claude,
        apiValues: values,
        samplers: {
            ...samplers,
            enabledSamplers: { [SamplerID.TOP_K]: false, [SamplerID.TOP_P]: false },
        },
        instruct: { system_prompt: 'sys' } as InstructType,
        prompt: [{ role: 'user', content: 'hi' }],
        stopSequence: [],
    })) as Record<string, unknown>
    expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'top_k')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'top_p')).toBe(false)
    expect(disabledPayload).toMatchObject({ temperature: 0.75 })
})

test('Google Gemini maps top_k to generationConfig.topK, omits disabled keys, and omits repetition_penalty', async () => {
    const geminiConfig = config()
    geminiConfig.payload = { type: 'gemini' }
    geminiConfig.request.samplerFields = [
        { samplerID: SamplerID.TEMPERATURE, externalName: 'temperature' },
        { samplerID: SamplerID.TOP_P, externalName: 'top_p' },
        { samplerID: SamplerID.TOP_K, externalName: 'top_k' },
        { samplerID: SamplerID.REPETITION_PENALTY, externalName: 'repetition_penalty' },
    ]

    const enabledPayload = (await buildRequest({
        apiConfig: geminiConfig,
        apiValues: values,
        samplers,
        instruct: {} as InstructType,
        prompt: [
            { role: 'system', content: 'Be helpful' },
            { role: 'user', content: 'Hello' },
        ],
        stopSequence: ['END'],
    })) as { generationConfig?: Record<string, unknown>; systemInstruction?: unknown }

    expect(enabledPayload.generationConfig).toMatchObject({
        temperature: 0.75,
        topP: 1,
        topK: 40,
        stopSequences: ['END'],
    })
    expect(
        Object.prototype.hasOwnProperty.call(enabledPayload.generationConfig, 'repetition_penalty')
    ).toBe(false)

    const disabledPayload = (await buildRequest({
        apiConfig: geminiConfig,
        apiValues: values,
        samplers: {
            ...samplers,
            enabledSamplers: { [SamplerID.TOP_K]: false, [SamplerID.TEMPERATURE]: false },
        },
        instruct: {} as InstructType,
        prompt: [{ role: 'user', content: 'Hello' }],
        stopSequence: [],
    })) as { generationConfig?: Record<string, unknown> }

    expect(disabledPayload.generationConfig).toEqual({ topP: 1 })
    expect(Object.prototype.hasOwnProperty.call(disabledPayload.generationConfig, 'topK')).toBe(
        false
    )
    expect(
        Object.prototype.hasOwnProperty.call(disabledPayload.generationConfig, 'temperature')
    ).toBe(false)
})

test('custom JSON payload strips disabled sampler macros cleanly without leaving null or 0', async () => {
    const template = config()
    template.request.samplerFields = [
        { samplerID: SamplerID.TEMPERATURE, externalName: 'temperature' },
        { samplerID: SamplerID.TOP_K, externalName: 'top_k' },
    ]
    template.payload = {
        type: 'custom',
        customPayload:
            '{"temperature": {{temp}}, "top_k": {{top_k}}, "max_tokens": {{generated_length}}}',
    }
    const result = await request(template, {
        ...samplers,
        enabledSamplers: { [SamplerID.TOP_K]: false },
    })
    expect(JSON.parse(result as string)).toEqual({
        temperature: 0.75,
        max_tokens: 128,
    })
})
