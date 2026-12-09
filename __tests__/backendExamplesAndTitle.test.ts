import { fetch as streamFetch } from 'expo/fetch'
import { TextDecoder, TextEncoder } from 'util'

import { AppSettings } from '../lib/constants/appSettings'
import { defaultSamplerConfig, SamplerID } from '../lib/constants/SamplerData'
import { defaultTemplates } from '../lib/engine/API/DefaultAPI'
import type { ContextBuilderParams } from '../lib/engine/API/ContextBuilder'
import { createExampleDataSource } from '../lib/engine/DataSources'
import { generateResponse } from '../lib/engine/Inference'
import { useConnectionStore } from '../lib/engine/API/connectionStore'
import { Tokenizer } from '../lib/engine/Tokenizer'
import { useTextFilterStore } from '../lib/hooks/TextFilter'
import { useAppModeStore } from '../lib/state/AppMode'
import { Characters } from '../lib/state/characters'
import { buildBlankCharacterCard } from '../lib/state/characters/schema'
import { Chats } from '../lib/state/chat'
import { defaultSystemPromptFormat, Instructs } from '../lib/state/Instructs'
import { Logger } from '../lib/state/Logger'
import { mmkv } from '../lib/storage/MMKV'

const mockMMKVBooleans = new Map<string, boolean>()

jest.mock('@vali98/react-native-png-utils', () => ({
    extractPngTextChunk: jest.fn(),
    replacePngTextChunk: jest.fn(),
}))
jest.mock('expo-asset', () => ({ Asset: { loadAsync: jest.fn() } }))
jest.mock('../assets/models/aibot.raw', () => 123)
jest.mock('../assets/user.png', () => 456)
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-file-system', () => ({ Paths: { document: { uri: '/document/' } } }))
jest.mock('cui-llama.rn', () => ({ RNLLAMA_MTMD_DEFAULT_MEDIA_MARKER: '<__media__>' }))
jest.mock('mime/lite', () => ({ __esModule: true, default: { getType: () => 'image/png' } }))
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }))
jest.mock('expo-notifications', () => ({}))
jest.mock('@vali98/react-native-fs', () => ({}))
jest.mock('../lib/engine/LocalInference', () => ({
    localInference: jest.fn(),
    verifyModelLoaded: jest.fn(),
}))
jest.mock('../components/views/Alert', () => ({
    __esModule: true,
    default: { alert: jest.fn() },
}))
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }))
jest.mock('expo-application', () => ({ nativeApplicationVersion: 'test' }))
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }))
jest.mock('react-native-background-actions', () => ({
    __esModule: true,
    default: { start: jest.fn((cb) => cb()), stop: jest.fn(async () => {}) },
}))
jest.mock('react-native-simple-toast', () => ({
    __esModule: true,
    default: { SHORT: 0, show: jest.fn() },
}))
jest.mock('i18next', () => ({ t: (key: string) => key }))
jest.mock('../db/db', () => ({ db: {}, sqliteDB: {} }))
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
jest.mock('../lib/state/AuthorNotes', () => ({
    AuthorNotes: { db: { query: { getActiveNotes: jest.fn(async () => []) } } },
}))
jest.mock('../lib/engine/DataSources/lorebookSource', () => ({
    __esModule: true,
    default: jest.fn(async () => []),
}))
jest.mock('../lib/state/characters/links', () => ({
    CharacterLinks: { db: { delete: { linksByTarget: jest.fn() } } },
}))
jest.mock('../lib/summaries/db', () => ({
    summaryList: () => ({ all: () => [] }),
}))
jest.mock('../lib/summaries/settingsStore', () => ({
    useSummarySettingsStore: {
        getState: () => ({ enabled: false, autoGenerate: false, summaryRetainCount: 0 }),
    },
}))
jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaPreferencesStore: {
            getState: () => ({ config: { context_length: 4096, threads: 2 } }),
        },
        useLlamaModelStore: { getState: () => ({ tokenLength: async () => 1 }) },
    },
}))
jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
    readBase64Async: jest.fn(),
    copyFile: jest.fn(),
    fileExists: jest.fn(),
}))
jest.mock('../lib/engine/generation/lifecycle', () => ({
    finishGeneration: jest.fn(async (id, reason) => {
        require('../lib/engine/generation/state').updateGeneration(id, {
            status: reason,
            persisted: true,
        })
        require('../lib/engine/generation/runtime').releaseGenerationRuntime(id)
    }),
}))

Object.assign(global, { TextEncoder, TextDecoder })

const makeStreamResponse = (payload: string) => {
    const bytes = new TextEncoder().encode(payload)
    let sent = false
    return {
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
    } as unknown as Awaited<ReturnType<typeof streamFetch>>
}

beforeEach(() => {
    mockMMKVBooleans.clear()
    jest.clearAllMocks()
    Logger.useLoggerStore.getState().flushLogs()
})

test('createExampleDataSource wraps non-empty mes_example in <example_dialogues> and omits blank examples', async () => {
    const source = createExampleDataSource()
    const baseParams = {
        instruct: { examples: true },
        character: { name: 'Lyra', mes_example: '{{user}}: Hi\n{{char}}: Hello!' },
        macros: { char: 'Lyra', user: 'Kael' },
        tokenizer: async (text: string) => text.length,
        cache: { characterCounts: { exampleTokens: 10 } },
    } as unknown as ContextBuilderParams

    const wrapped = await source.retrieve(baseParams, [], 500, 0, 0, true)
    expect(wrapped).toEqual([
        {
            content: '<example_dialogues>\nKael: Hi\nLyra: Hello!\n</example_dialogues>',
            source: 'character_examples',
            tokenLength: '<example_dialogues>\nKael: Hi\nLyra: Hello!\n</example_dialogues>'.length,
            position: { type: 'relative', location: 'afterSystem' },
        },
    ])

    // Exceeds remaining budget when XML wrapper is included -> dropped
    expect(await source.retrieve(baseParams, [], 40, 0, 0, true)).toEqual([])
    // Dropped when chat history is truncated
    expect(await source.retrieve(baseParams, [], 500, 0, 0, false)).toEqual([])

    // Blank / whitespace examples omitted cleanly
    const blankParams = {
        ...baseParams,
        character: { name: 'Lyra', mes_example: '   \n  ' },
    } as unknown as ContextBuilderParams
    expect(await source.retrieve(blankParams, [], 500, 0, 0, true)).toEqual([])
})

test('Instructs.getStopSequence fixes extra-space bug to \\nName: using separate user and character cards', () => {
    Characters.useUserStore.setState({ card: { name: 'Player One' } as any })
    Characters.useCharacterState.setState({ card: { name: 'Heroine' } as any })
    Instructs.useInstruct.setState({
        data: {
            ...Instructs.defaultInstruct,
            names: true,
            stop_sequence: '### Instruction',
            use_common_stop: false,
        },
    })

    expect(Instructs.useInstruct.getState().getStopSequence()).toEqual([
        '\nPlayer One:',
        '\nHeroine:',
        '### Instruction',
    ])
})

test('end-to-end auto-title generation sends isolated payload and logs Raw Request Payload before updating chat name', async () => {
    mockMMKVBooleans.set(AppSettings.PrintContext, true)
    mockMMKVBooleans.set(AppSettings.AutoGenerateTitle, true)
    mockMMKVBooleans.set(AppSettings.BypassContextLength, false)

    const userCard = { ...buildBlankCharacterCard('Traveler').data, id: 2, description: 'User bio' }
    const charCard = {
        ...buildBlankCharacterCard('Oracle').data,
        id: 1,
        description: 'Secret oracle bio',
        personality: 'Cryptic',
        scenario: 'Temple of Mist',
        mes_example: '{{user}}: Who?\n{{char}}: Watch.',
        links: [],
    }
    const openRouter = JSON.parse(
        JSON.stringify(defaultTemplates.find((item) => item.name === 'Open Router'))
    )
    useAppModeStore.setState({ appMode: 'remote' })
    useTextFilterStore.setState({ sendFilteredText: true, filter: [] })
    Tokenizer.useTokenizerState.setState({
        model: { tokenize: async (text: string) => ({ tokens: [...text] }) } as any,
    })
    useConnectionStore.setState({
        connections: [
            {
                ...openRouter.defaultValues,
                id: 1,
                friendlyName: 'OR',
                configName: 'Open Router',
                key: 'sk-test',
                model: { id: 'deepseek/deepseek-chat' },
                customFields: JSON.stringify({ temperature: 0.99, custom_override: true }),
            },
        ],
        activeConnectionId: 1,
    })
    Instructs.useInstruct.setState({
        data: {
            ...Instructs.defaultInstruct,
            system_prompt_format: defaultSystemPromptFormat,
            system_prompt: 'Roleplay as {{char}}.',
            names: true,
            use_common_stop: true,
            stop_sequence: '<|im_end|>',
        },
    })
    Characters.useUserStore.setState({ card: userCard as any })
    jest.spyOn(Characters.db.live, 'card').mockReturnValue({ sync: () => charCard } as any)
    jest.spyOn(Chats.actions, 'countMessageTokens').mockImplementation(
        async (message, tokenize) => tokenize(message.swipes.find((s) => s.active)?.swipe ?? '')
    )
    jest.spyOn(Chats.db.query, 'chatRow').mockReturnValue({ id: 10, character_id: 1 } as any)
    jest.spyOn(Chats.db.query, 'chatName').mockReturnValue('New Chat')
    jest.spyOn(Chats.db.query, 'historyCutoff').mockReturnValue(undefined)
    jest.spyOn(Chats.db.query, 'historyHints').mockImplementation((_chatId, opts) => {
        if (opts?.beforeId !== undefined && opts.beforeId <= 1) return []
        return [
            { id: 2, is_user: false, tokens: 0, nameTokens: 0, imageTokens: 0 },
            {
                id: 1,
                is_user: true,
                tokens: 'Tell me about the ancient ruins.'.length,
                nameTokens: 2,
                imageTokens: 0,
            },
        ]
    })
    jest.spyOn(Chats.db.query, 'swipeContext').mockReturnValue({
        chat_id: 10,
        character_id: 1,
        character_name: 'Oracle',
    })
    jest.spyOn(Chats.db.query, 'swipe').mockReturnValue(undefined)
    const updateChatSpy = jest.spyOn(Chats.db.update, 'chat').mockImplementation((() => ({})) as any)

    const recentUserMsg = {
        id: 1,
        chat_id: 10,
        name: 'Traveler',
        is_user: true,
        order: 0,
        swipe_id: 0,
        attachments: [],
        swipes: [
            {
                id: 11,
                entry_id: 1,
                swipe: 'Tell me about the ancient ruins.',
                active: true,
                token_length: null,
                reset_length: null,
                timings: null,
                send_date: new Date(),
                gen_started: new Date(),
                gen_finished: new Date(),
            },
        ],
    }
    const assistantMsg = {
        id: 2,
        chat_id: 10,
        name: 'Oracle',
        is_user: false,
        order: 1,
        swipe_id: 0,
        attachments: [],
        swipes: [
            {
                id: 31,
                entry_id: 2,
                swipe: '',
                active: true,
                token_length: null,
                reset_length: null,
                timings: null,
                send_date: new Date(),
                gen_started: new Date(),
                gen_finished: new Date(),
            },
        ],
    }
    jest.spyOn(Chats.db.live, 'historyPage').mockReturnValue({
        sync: () => [assistantMsg, recentUserMsg],
    } as any)

    require('../lib/state/samplerStore').useSamplerStore.setState({
        currentConfigId: 1,
        nextConfigId: 2,
        configList: [
            {
                id: 1,
                name: 'RP',
                data: {
                    ...defaultSamplerConfig,
                    [SamplerID.TEMPERATURE]: 1.3,
                    [SamplerID.TOP_K]: 50,
                    [SamplerID.REPETITION_PENALTY]: 1.25,
                    [SamplerID.FREQUENCY_PENALTY]: 0.5,
                    [SamplerID.PRESENCE_PENALTY]: 0.4,
                    [SamplerID.REASONING_EFFORT]: 'high',
                },
            },
        ],
    })

    jest.mocked(streamFetch)
        .mockResolvedValueOnce(
            makeStreamResponse(
                'data: {"choices":[{"delta":{"content":"The ruins whisper of forgotten stars."}}]}\n\ndata: [DONE]\n\n'
            )
        )
        .mockResolvedValueOnce(
            makeStreamResponse(
                JSON.stringify(
                    {
                        choices: [
                            {
                                index: 0,
                                message: { role: 'assistant', content: 'Ancient Starlit Ruins' },
                                finish_reason: 'stop',
                            },
                        ],
                    },
                    null,
                    2
                )
            )
        )

    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    try {
        await generateResponse(31)
        for (let i = 0; i < 60 && updateChatSpy.mock.calls.length === 0; i++) {
            await new Promise((resolve) => setTimeout(resolve, 10))
        }

        expect(streamFetch).toHaveBeenCalledTimes(2)
        const chatBody = JSON.parse(
            (jest.mocked(streamFetch).mock.calls[0][1] as { body: string }).body
        )
        const titleBody = JSON.parse(
            (jest.mocked(streamFetch).mock.calls[1][1] as { body: string }).body
        )

        // Chat turn uses XML blocks, customFields override, and clean stops
        expect(chatBody.messages[0].content).toContain('<character_description>')
        expect(chatBody.messages[0].content).toContain('<example_dialogues>')
        expect(chatBody.custom_override).toBe(true)
        expect(chatBody.stop).toEqual(['\nTraveler:', '\nOracle:'])

        // Title turn is completely isolated
        expect(titleBody).toEqual({
            model: 'deepseek/deepseek-chat',
            messages: [
                { role: 'user', content: 'Tell me about the ancient ruins.' },
                { role: 'assistant', content: 'The ruins whisper of forgotten stars.' },
                {
                    role: 'user',
                    content:
                        'Generate a short 2-4 word title for this chat. Only Respond with the title and nothing else.',
                },
            ],
            temperature: 0.3,
            max_tokens: 32,
            stream: false,
            reasoning: { enabled: false },
        })
        expect(JSON.stringify(titleBody)).not.toContain('Secret oracle bio')
        expect(JSON.stringify(titleBody)).not.toContain('<example_dialogues>')
        expect(Object.prototype.hasOwnProperty.call(titleBody, 'stop')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titleBody, 'custom_override')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titleBody, 'top_k')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titleBody, 'repetition_penalty')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titleBody, 'frequency_penalty')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(titleBody, 'presence_penalty')).toBe(false)

        const rawLogs = Logger.useLoggerStore
            .getState()
            .logs.filter((entry) => entry.message.includes('Raw Request Payload'))
        expect(rawLogs).toHaveLength(2)
        expect(rawLogs[0].message).toContain(JSON.stringify(chatBody, null, 2))
        expect(rawLogs[1].message).toContain(JSON.stringify(titleBody, null, 2))
        expect(updateChatSpy).toHaveBeenCalledWith(10, { name: 'Ancient Starlit Ruins' })
    } finally {
        consoleSpy.mockRestore()
    }
})
