import { defaultSamplerConfig, SamplerID } from '../lib/constants/SamplerData'
import type { APIConfiguration, APIValues } from '../lib/engine/API/APIBuilder.types'
import { defaultTemplates } from '../lib/engine/API/DefaultAPI'
import {
    buildRequest,
    normalizeItalicSpacing,
    sanitizeOutboundMessages,
} from '../lib/engine/API/RequestBuilder'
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
    { limit: 5, expectedCount: 4 },
    { limit: undefined, expectedCount: 4 },
    { limit: 2, expectedCount: 2 },
    { limit: 0, expectedCount: 0 },
])(
    'OpenAI chat completions caps stop sequences at 4, deduplicates, strips EOS/local stops, and omits empty stop ($limit)',
    async ({ limit, expectedCount }) => {
        const template = config()
        template.request.stopSequenceLimit = limit
        const stops = [
            '</s>',
            '<|im_end|>',
            '<|eot_id|>',
            '### Instruction',
            'a',
            'b',
            'a',
            'c',
            'd',
            'e',
            'f',
        ]
        const result = (await buildRequest({
            apiConfig: template,
            apiValues: values,
            samplers,
            instruct: { stop_sequence: 'LOCAL_STOP' } as InstructType,
            prompt: [{ role: 'user', content: 'hello' }],
            stopSequence: [...stops, 'LOCAL_STOP'],
        })) as Record<string, unknown>
        const expected = ['a', 'b', 'c', 'd'].slice(0, expectedCount)
        if (expected.length === 0) {
            expect(Object.prototype.hasOwnProperty.call(result, template.request.stopKey)).toBe(
                false
            )
        } else {
            expect(result).toHaveProperty(template.request.stopKey, expected)
        }
    }
)

test('text completions still respects configured stopSequenceLimit while omitting empty stop', async () => {
    const template = JSON.parse(
        JSON.stringify(defaultTemplates.find((item) => item.name === 'Text Completions'))
    ) as APIConfiguration
    template.request.stopSequenceLimit = 5
    const stops = ['a', 'b', 'c', 'd', 'e', 'f', 'a']
    const result = (await buildRequest({
        apiConfig: template,
        apiValues: values,
        samplers,
        instruct: {} as InstructType,
        prompt: 'prompt',
        stopSequence: stops,
    })) as Record<string, unknown>
    expect(result).toHaveProperty('stop', ['a', 'b', 'c', 'd', 'e'])

    const emptyResult = (await buildRequest({
        apiConfig: template,
        apiValues: values,
        samplers,
        instruct: {} as InstructType,
        prompt: 'prompt',
        stopSequence: [],
    })) as Record<string, unknown>
    expect(Object.prototype.hasOwnProperty.call(emptyResult, 'stop')).toBe(false)
})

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
    const result = request(template, {
        ...samplers,
        enabledSamplers: { [SamplerID.TOP_K]: false },
    })
    expect(JSON.parse((await result) as string)).toEqual({
        temperature: 0.75,
        max_tokens: 128,
    })
})

describe('Provider-safe reasoning object mapping', () => {
    const openRouterTemplate = () =>
        JSON.parse(
            JSON.stringify(defaultTemplates.find((item) => item.name === 'Open Router'))
        ) as APIConfiguration

    test('Disabled reasoning effort sets reasoning.enabled=false and omits effort and max_tokens', async () => {
        const payload = (await request(openRouterTemplate(), {
            ...samplers,
            [SamplerID.REASONING_EFFORT]: 'disabled',
            [SamplerID.REASONING_MAX_TOKENS]: 2048,
            [SamplerID.REASONING_EXCLUDE]: false,
            enabledSamplers: {
                [SamplerID.REASONING_EFFORT]: true,
                [SamplerID.REASONING_MAX_TOKENS]: true,
                [SamplerID.REASONING_EXCLUDE]: false,
            },
        })) as Record<string, unknown>

        expect(payload.reasoning).toEqual({ enabled: false })
    })

    test('Low/Medium/High reasoning effort maps lowercase and respects exclude & max_tokens toggles', async () => {
        const payload = (await request(openRouterTemplate(), {
            ...samplers,
            [SamplerID.REASONING_EFFORT]: 'High' as any,
            [SamplerID.REASONING_EXCLUDE]: true,
            [SamplerID.REASONING_MAX_TOKENS]: 4096,
            enabledSamplers: {
                [SamplerID.REASONING_EFFORT]: true,
                [SamplerID.REASONING_EXCLUDE]: true,
                [SamplerID.REASONING_MAX_TOKENS]: true,
            },
        })) as Record<string, unknown>

        expect(payload.reasoning).toEqual({
            effort: 'high',
            exclude: true,
            max_tokens: 4096,
        })
    })

    test('omits reasoning completely when all reasoning toggles are OFF or resulting object is empty', async () => {
        const allOff = (await request(openRouterTemplate(), {
            ...samplers,
            [SamplerID.REASONING_EFFORT]: 'high',
            [SamplerID.REASONING_EXCLUDE]: true,
            [SamplerID.REASONING_MAX_TOKENS]: 1024,
            enabledSamplers: {
                [SamplerID.REASONING_EFFORT]: false,
                [SamplerID.REASONING_EXCLUDE]: false,
                [SamplerID.REASONING_MAX_TOKENS]: false,
            },
        })) as Record<string, unknown>
        expect(Object.prototype.hasOwnProperty.call(allOff, 'reasoning')).toBe(false)

        const emptyTokens = (await request(openRouterTemplate(), {
            ...samplers,
            [SamplerID.REASONING_EFFORT]: 'low',
            [SamplerID.REASONING_EXCLUDE]: true,
            [SamplerID.REASONING_MAX_TOKENS]: 0,
            enabledSamplers: {
                [SamplerID.REASONING_EFFORT]: false,
                [SamplerID.REASONING_EXCLUDE]: false,
                [SamplerID.REASONING_MAX_TOKENS]: true,
            },
        })) as Record<string, unknown>
        expect(Object.prototype.hasOwnProperty.call(emptyTokens, 'reasoning')).toBe(false)

        const nonOpenRouter = (await request(config(), {
            ...samplers,
            [SamplerID.REASONING_EFFORT]: 'high',
            [SamplerID.REASONING_EXCLUDE]: true,
            [SamplerID.REASONING_MAX_TOKENS]: 1024,
        })) as Record<string, unknown>
        expect(Object.prototype.hasOwnProperty.call(nonOpenRouter, 'reasoning')).toBe(false)
    })
})

describe('repetition_penalty serialization and custom extra JSON precedence', () => {
    test('repetition_penalty is serialized at root when ON and != 1.0, and omitted when OFF or === 1.0', async () => {
        const onNonDefault = (await request(config(), {
            ...samplers,
            [SamplerID.REPETITION_PENALTY]: 1.15,
            enabledSamplers: { [SamplerID.REPETITION_PENALTY]: true },
        })) as Record<string, unknown>
        expect(onNonDefault.repetition_penalty).toBe(1.15)

        const equalToOne = (await request(config(), {
            ...samplers,
            [SamplerID.REPETITION_PENALTY]: 1.0,
            enabledSamplers: { [SamplerID.REPETITION_PENALTY]: true },
        })) as Record<string, unknown>
        expect(Object.prototype.hasOwnProperty.call(equalToOne, 'repetition_penalty')).toBe(false)

        const toggledOff = (await request(config(), {
            ...samplers,
            [SamplerID.REPETITION_PENALTY]: 1.25,
            enabledSamplers: { [SamplerID.REPETITION_PENALTY]: false },
        })) as Record<string, unknown>
        expect(Object.prototype.hasOwnProperty.call(toggledOff, 'repetition_penalty')).toBe(false)
    })

    test('valid JSON customFields merge last after steps 1-3 so user overrides take precedence, and invalid JSON is ignored', async () => {
        const openRouter = JSON.parse(
            JSON.stringify(defaultTemplates.find((item) => item.name === 'Open Router'))
        ) as APIConfiguration

        const overridden = (await buildRequest({
            apiConfig: openRouter,
            apiValues: {
                ...values,
                customFields: JSON.stringify({
                    temperature: 0.25,
                    repetition_penalty: 1.05,
                    stop: ['OVERRIDE_STOP'],
                    reasoning: { effort: 'medium' },
                    provider: { order: ['Anthropic'] },
                }),
            },
            samplers: {
                ...samplers,
                [SamplerID.REPETITION_PENALTY]: 1.0,
                [SamplerID.REASONING_EFFORT]: 'disabled',
            },
            instruct: {} as InstructType,
            prompt: [{ role: 'user', content: 'hi' }],
            stopSequence: ['\nUser:'],
        })) as Record<string, unknown>

        expect(overridden).toMatchObject({
            temperature: 0.25,
            repetition_penalty: 1.05,
            stop: ['OVERRIDE_STOP'],
            reasoning: { effort: 'medium' },
            provider: { order: ['Anthropic'] },
        })

        const invalidCustom = (await buildRequest({
            apiConfig: openRouter,
            apiValues: { ...values, customFields: '{ invalid json' },
            samplers,
            instruct: {} as InstructType,
            prompt: [{ role: 'user', content: 'hi' }],
            stopSequence: [],
        })) as Record<string, unknown>
        expect(invalidCustom.temperature).toBe(0.75)
    })
})

describe('Read-only outbound messages sanitizer', () => {
    test('strips closed and unclosed <think> from assistant turns without altering user think tags or mutating inputs', async () => {
        const original = Object.freeze([
            Object.freeze({ role: 'system', content: 'System <think>keep</think>' }),
            Object.freeze({ role: 'user', content: 'User literal <think>keep</think>' }),
            Object.freeze({
                role: 'assistant',
                content: '<think>secret reasoning</think>\n  * waves * Hello there!  ',
            }),
            Object.freeze({ role: 'user', content: 'Follow up 1' }),
            Object.freeze({ role: 'user', content: 'Follow up 2' }),
            Object.freeze({
                role: 'assistant',
                content: 'Partial answer <think>truncated reasoning',
            }),
        ])

        const payload = (await buildRequest({
            apiConfig: config(),
            apiValues: values,
            samplers,
            instruct: {} as InstructType,
            prompt: original as any,
            stopSequence: [],
        })) as { messages: Array<{ role: string; content: unknown }> }

        expect(payload.messages).toEqual([
            { role: 'system', content: 'System <think>keep</think>' },
            { role: 'user', content: 'User literal <think>keep</think>' },
            { role: 'assistant', content: '*waves* Hello there!' },
            { role: 'user', content: 'Follow up 1\n\nFollow up 2' },
            { role: 'assistant', content: 'Partial answer' },
        ])
        expect(original[2].content).toBe('<think>secret reasoning</think>\n  * waves * Hello there!  ')
    })

    test('preserves multimodal arrays while sanitizing text parts and merging consecutive identical roles', () => {
        const frozenImagePart = Object.freeze({
            type: 'image_url',
            image_url: { url: 'data:image/png;base64,AAA' },
        })
        const messages = Object.freeze([
            Object.freeze({
                role: 'user',
                content: Object.freeze([{ type: 'text', text: 'First look' }, frozenImagePart]),
            }),
            Object.freeze({
                role: 'user',
                content: 'Second look',
            }),
            Object.freeze({
                role: 'assistant',
                content: Object.freeze([
                    Object.freeze({
                        type: 'text',
                        text: '<think>hidden</think> * nods * Noted.',
                    }),
                ]),
            }),
            Object.freeze({
                role: 'assistant',
                content: '<think>only thought</think>',
            }),
            Object.freeze({
                role: 'assistant',
                content: 'Continued reply.',
            }),
        ])

        const sanitized = sanitizeOutboundMessages(messages as any)
        expect(sanitized).toEqual([
            {
                role: 'user',
                content: [
                    { type: 'text', text: 'First look' },
                    { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } },
                    { type: 'text', text: 'Second look' },
                ],
            },
            {
                role: 'assistant',
                content: [{ type: 'text', text: '*nods* Noted.\n\nContinued reply.' }],
            },
        ])
    })

    test('normalizes sloppy single-asterisk italics safely without altering bold, multi-line spans, or bullet lists', () => {
        expect(normalizeItalicSpacing('* action *')).toBe('*action*')
        expect(normalizeItalicSpacing('* smiles* and *waves *')).toBe('*smiles* and *waves*')
        expect(normalizeItalicSpacing('*one* and *two*')).toBe('*one* and *two*')
        expect(normalizeItalicSpacing('*one* and * two *')).toBe('*one* and *two*')
        expect(normalizeItalicSpacing('**bold** and ** spaced bold **')).toBe(
            '**bold** and ** spaced bold **'
        )
        expect(normalizeItalicSpacing('***triple***')).toBe('***triple***')
        expect(normalizeItalicSpacing('* item 1\n* item 2\n* **bold** item')).toBe(
            '* item 1\n* item 2\n* **bold** item'
        )
        expect(normalizeItalicSpacing('* item with *italic* and * sloppy *')).toBe(
            '* item with *italic* and *sloppy*'
        )
        expect(normalizeItalicSpacing('* unclosed\nsecond line *')).toBe('* unclosed\nsecond line *')
        expect(normalizeItalicSpacing('*   *')).toBe('*   *')
    })
})

describe('Isolated title generation payload', () => {
    test('omits user samplers, stop, customFields, and reasoning unless endpoint targets openrouter.ai', async () => {
        const openAI = config()
        const titlePayloadOpenAI = (await buildRequest({
            apiConfig: openAI,
            apiValues: {
                ...values,
                endpoint: 'https://api.openai.com/v1/chat/completions',
                customFields: '{"temperature": 0.99, "extra": true}',
            },
            samplers: {
                ...samplers,
                [SamplerID.TEMPERATURE]: 1.4,
                [SamplerID.TOP_K]: 60,
                [SamplerID.REPETITION_PENALTY]: 1.3,
                [SamplerID.FREQUENCY_PENALTY]: 0.5,
                [SamplerID.PRESENCE_PENALTY]: 0.4,
            },
            instruct: {} as InstructType,
            prompt: [
                { role: 'system', content: '' },
                { role: 'user', content: 'Hello!' },
                { role: 'assistant', content: 'Welcome!' },
                { role: 'user', content: 'Generate a short 2-4 word title for this chat.' },
            ],
            stopSequence: ['\nUser:', 'STOP'],
            isTitleGeneration: true,
        })) as Record<string, unknown>

        expect(titlePayloadOpenAI).toEqual({
            model: 'test-model',
            messages: [
                { role: 'user', content: 'Hello!' },
                { role: 'assistant', content: 'Welcome!' },
                { role: 'user', content: 'Generate a short 2-4 word title for this chat.' },
            ],
            temperature: 0.3,
            max_tokens: 32,
            stream: false,
        })
        expect(Object.prototype.hasOwnProperty.call(titlePayloadOpenAI, 'reasoning')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titlePayloadOpenAI, 'stop')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titlePayloadOpenAI, 'extra')).toBe(false)

        const openRouter = JSON.parse(
            JSON.stringify(defaultTemplates.find((item) => item.name === 'Open Router'))
        ) as APIConfiguration
        const titlePayloadOpenRouter = (await buildRequest({
            apiConfig: openRouter,
            apiValues: {
                ...openRouter.defaultValues,
                configName: 'Open Router',
                model: { id: 'deepseek/deepseek-r1' },
                customFields: '{"temperature": 0.99}',
            },
            samplers: {
                ...samplers,
                [SamplerID.REASONING_EFFORT]: 'high',
            },
            instruct: {} as InstructType,
            prompt: [{ role: 'user', content: 'Title please' }],
            stopSequence: ['STOP'],
            isTitleGeneration: true,
        })) as Record<string, unknown>

        expect(titlePayloadOpenRouter).toEqual({
            model: 'deepseek/deepseek-r1',
            messages: [{ role: 'user', content: 'Title please' }],
            temperature: 0.3,
            max_tokens: 32,
            stream: false,
            reasoning: { enabled: false },
        })

        // Query param spoofing openrouter.ai must NOT receive reasoning field.
        const spoofedPayload = (await buildRequest({
            apiConfig: openRouter,
            apiValues: {
                ...openRouter.defaultValues,
                endpoint: 'https://proxy.example.com/v1/chat/completions?target=openrouter.ai',
                configName: 'Open Router',
                model: { id: 'test-model' },
            },
            samplers,
            instruct: {} as InstructType,
            prompt: [{ role: 'user', content: 'Title please' }],
            stopSequence: [],
            isTitleGeneration: true,
        })) as Record<string, unknown>
        expect(Object.prototype.hasOwnProperty.call(spoofedPayload, 'reasoning')).toBe(false)
    })
})
