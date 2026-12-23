import React, { act } from 'react'
import { Image, StyleSheet, Text, TextInput } from 'react-native'

import ChatAppearancePreview from '../components/settings/ChatAppearancePreview'
import { AppSettings } from '../lib/constants/appSettings'
import { buildChatCompletionContext } from '../lib/engine/API/ContextBuilder'
import { defaultTemplates } from '../lib/engine/API/DefaultAPI'
import { sanitizeOutboundMessages } from '../lib/engine/API/RequestBuilder'
import {
    buildImpersonationInstruction,
    cleanImpersonatedDraft,
    impersonateUser,
    useImpersonationState,
} from '../lib/engine/impersonate'
import { formatRegenerateInstruction, regenerateResponse } from '../lib/engine/Inference'
import {
    clampAvatarBlur,
    clampAvatarDim,
    DEFAULT_AVATAR_BLUR,
    DEFAULT_AVATAR_DIM,
} from '../lib/state/BackgroundImage'
import type { ChatMessage } from '../lib/state/chat'
import { useChatInputTextStore } from '../lib/state/components/ChatInput'
import { DefaultColorSchemes } from '../lib/theme/ThemeColor'
import { withAlpha } from '../lib/theme/contrast'
import { resolveChatBackground } from '../lib/utils/chatBackground'
import ChatInputOptions from '../screens/ChatScreen/ChatInput/ChatInputOptions'
import ChatSwipes from '../screens/ChatScreen/ChatWindow/ChatSwipes'
import ChatWindow from '../screens/ChatScreen/ChatWindow'
import RegenerateSheet, {
    toggleRegenerateInstruction,
} from '../screens/ChatScreen/ChatWindow/RegenerateSheet'

const mockMMKVState = new Map<string, boolean>()
const mockMMKVListeners = new Set<() => void>()
let mockThemeColor = DefaultColorSchemes.lavenderDark
let mockBackgroundState: {
    image?: string
    avatarBlur?: number
    avatarDim?: number
} = {
    image: undefined,
    avatarBlur: DEFAULT_AVATAR_BLUR,
    avatarDim: DEFAULT_AVATAR_DIM,
}
let mockCharacterCard: {
    id: number
    name: string
    image_id: number
    background_image?: number | null
} = {
    id: 1,
    name: 'Seraphina',
    image_id: 42,
    background_image: null,
}
const mockOpenPersonaPicker = jest.fn()
const mockBuildAndSendRequest = jest.fn()
const mockCaptureGenerationInputs = jest.fn()
const mockPrepareGenerationContext = jest.fn()
const mockCreateTurn = jest.fn()
const mockRunGenerationTask = jest.fn((fn: () => Promise<void>) => fn())
let mockActiveSwipe = {
    id: 10,
    entry_id: 5,
    swipe: 'Old rejected draft',
    active: true,
    send_date: new Date('2026-01-01T10:00:00Z'),
    gen_started: new Date('2026-01-01T10:00:00Z'),
    gen_finished: new Date('2026-01-01T10:00:05Z'),
    timings: null,
    token_length: null,
    reset_length: 4,
}
let mockLastCapturedRuntime: any
let mockChatMessages: ChatMessage[] = []

jest.mock('react-native-mmkv', () => {
    const { useCallback, useSyncExternalStore } = require('react')
    return {
        useMMKVBoolean: (key: string) => {
            const value = useSyncExternalStore(
                useCallback((listener: () => void) => {
                    mockMMKVListeners.add(listener)
                    return () => mockMMKVListeners.delete(listener)
                }, []),
                () => mockMMKVState.get(key),
                () => mockMMKVState.get(key)
            )
            return [
                value,
                (next: boolean) => {
                    mockMMKVState.set(key, next)
                    mockMMKVListeners.forEach((l) => l())
                },
            ]
        },
    }
})

jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: (key: string) => mockMMKVState.get(key),
        getString: () => undefined,
        set: jest.fn(),
        remove: jest.fn(),
    },
    createMMKVStorage: () => ({
        getItem: () => null,
        setItem: jest.fn(),
        removeItem: jest.fn(),
    }),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, defaultValue?: string) => defaultValue ?? key,
    }),
}))

jest.mock('i18next', () => ({
    t: (key: string) => key,
}))

jest.mock('expo-router', () => ({
    useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
    useFocusEffect: jest.fn(),
}))

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-image', () => ({
    Image: (props: object) => require('react').createElement('ExpoImage', props),
    ImageBackground: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('ImageBackground', props, children),
}))

jest.mock('expo-linear-gradient', () => ({
    LinearGradient: (props: object) => require('react').createElement('LinearGradient', props),
}))

jest.mock('expo-crypto', () => ({
    randomUUID: () => 'uuid-test',
}))

jest.mock('expo-document-picker', () => ({
    getDocumentAsync: jest.fn(),
}))

jest.mock('react-native-reanimated', () => {
    const ReactModule = require('react')
    return {
        __esModule: true,
        default: {
            View: (props: object) => ReactModule.createElement('AnimatedView', props),
        },
        useAnimatedRef: () => ({ current: null }),
        useSharedValue: (value: unknown) => ({ value, set: jest.fn() }),
        makeMutable: (value: unknown) => ({ value, set: jest.fn() }),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        useFrameCallback: () => ({ setActive: jest.fn() }),
        withTiming: (value: unknown) => value,
        measure: () => null,
    }
})

jest.mock('@react-native-vector-icons/ant-design/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('AntDesign', props),
}))

jest.mock('../components/icons/ThemedIcon', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('ThemedIcon', props),
}))

jest.mock('../components/buttons/IconButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('IconButton', props),
}))

jest.mock('../components/views/FadeBackdrop', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('FadeBackdrop', props),
}))

jest.mock('../components/views/GlassSurface', () => ({
    FloatingBottomGradient: () => null,
    GlassSurface: ({ children }: { children?: React.ReactNode }) =>
        require('react').createElement('GlassSurface', null, children),
}))

jest.mock('../components/text/TText', () => ({
    __esModule: true,
    default: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('TText', props, children),
}))

jest.mock('../components/views/HeaderTitle', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/EdgeFade', () => ({
    EdgeFadeFlatList: (props: object) => require('react').createElement('EdgeFadeFlatList', props),
}))

jest.mock('../components/views/Drawer', () => ({
    __esModule: true,
    default: {
        ID: { SETTINGS: 'settings', CHATLIST: 'chats' },
        useDrawerStore: (selector: (s: { values: Record<string, boolean> }) => unknown) =>
            selector({ values: {} }),
    },
}))

jest.mock('../components/guides/GuideTarget', () => ({
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) =>
        require('react').createElement(require('react').Fragment, null, children),
}))

jest.mock('../components/views/ContextUsage', () => ({
    __esModule: true,
    default: () => require('react').createElement('ContextUsage'),
}))

jest.mock('../components/views/ContextMenu', () => {
    const ReactModule = require('react')
    const Root = ({ children }: { children?: React.ReactNode }) =>
        ReactModule.createElement('ContextMenu', null, children)
    Root.Trigger = ({ children, ...props }: any) =>
        ReactModule.createElement('ContextMenuTrigger', props, children)
    Root.Body = ({ children }: { children?: React.ReactNode }) =>
        ReactModule.createElement('ContextMenuBody', null, children)
    Root.Button = (props: object) => ReactModule.createElement('ContextMenuButton', props)
    Root.Divider = () => ReactModule.createElement('ContextMenuDivider')
    return { __esModule: true, default: Root }
})

jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: mockThemeColor,
            spacing: { xs: 2, s: 4, sm: 6, m: 8, l: 12, xl: 16 },
            borderRadius: { m: 8, l: 12, xl: 16 },
            fontSize: { s: 12, m: 14, l: 16, xl: 18 },
        }),
    },
}))

jest.mock('../lib/utils/chatFont', () => ({
    useChatFontFamily: () => 'TestCustomFont',
}))

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
    copyFile: jest.fn(),
    deleteFile: jest.fn(),
    readBase64Async: jest.fn(),
}))

jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQuerySync: () => ({ data: [], updatedAt: Date.now() }),
    useLiveQueryAsync: () => ({ data: [{ id: 10 }, { id: 11 }] }),
}))

jest.mock('../lib/hooks/Debounce', () => ({
    useDebounce: (fn: (...args: any[]) => unknown) => fn,
}))

jest.mock('../lib/hooks/useChatBubbleStyle', () => ({
    useChatBubbleStyle: () => ({}),
    useChatComposerStyles: () => ({
        transparent: false,
        inputBackgroundColor: 'transparent',
        iconBackdropColor: 'transparent',
    }),
}))

jest.mock('../lib/state/AppMode', () => ({
    useAppMode: () => ({ appMode: 'remote' }),
    useAppModeStore: { getState: () => ({ appMode: 'remote' }) },
}))

jest.mock('../lib/state/BackgroundImage', () => {
    const actual = jest.requireActual('../lib/state/BackgroundImage')
    return {
        ...actual,
        useBackgroundStore: (selector: (s: typeof mockBackgroundState) => unknown) =>
            selector(mockBackgroundState),
    }
})

jest.mock('../lib/state/characters', () => ({
    Characters: {
        useCharacterState: (selector: (s: { card: typeof mockCharacterCard }) => unknown) =>
            selector({ card: mockCharacterCard }),
        useUserStore: (selector: (s: { card: { name: string; image_id: number } }) => unknown) =>
            selector({ card: { name: 'Alice', image_id: 7 } }),
        getCardImageUri: (id: number) => `file:///cards/${id}.png`,
    },
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChat: () => ({ chatId: 1 }),
        useChatState: (selector: (s: { id: number }) => unknown) => selector({ id: 1 }),
        actions: {
            createTurn: (...args: unknown[]) => mockCreateTurn(...args),
            createSwipe: jest.fn(),
        },
        db: {
            live: {
                messageIds: () => ({}),
                swipeIds: () => ({}),
            },
            update: {
                chat: jest.fn(),
                activeSwipe: jest.fn(),
            },
            query: {
                swipeContext: () => ({ chat_id: 1, character_id: 1, character_name: 'Seraphina' }),
                swipe: () => mockActiveSwipe,
                reasoning: () => null,
                chatName: () => 'Test Chat',
            },
        },
    },
}))

jest.mock('../lib/state/Logger', () => ({
    Logger: {
        info: jest.fn(),
        warn: jest.fn(),
        warnToast: jest.fn(),
        error: jest.fn(),
        errorToast: jest.fn(),
        infoToast: jest.fn(),
        stackTrace: jest.fn(),
    },
}))

jest.mock('../lib/state/Instructs', () => ({
    defaultSystemPromptFormat:
        '{{system_prefix}}{{system_prompt}}\n{{character_desc}}\n{{personality}}\n{{scenario}}\n{{user_desc}}{{system_suffix}}',
    Instructs: { defaultInstruct: {} },
}))

jest.mock('../lib/state/Macros', () => ({
    getActiveMacros: () => ({ char: 'Seraphina', user: 'Alice' }),
    replaceMacros: (text: string) => text,
}))

jest.mock('../lib/state/chat/state', () => ({
    useChatState: { getState: () => ({ id: 1 }) },
}))

jest.mock('../lib/summaries/panelState', () => ({
    useSummaryPanelState: (selector: (s: { open: () => void }) => unknown) =>
        selector({ open: jest.fn() }),
}))

jest.mock('../lib/summaries/db', () => ({
    summaryList: () => ({ all: () => [] }),
}))

jest.mock('../lib/summaries/settingsStore', () => ({
    useSummarySettingsStore: { getState: () => ({ enabled: false, autoGenerate: false }) },
}))

jest.mock('../screens/ChatScreen/AuthorNote', () => ({
    useAuthorNoteState: () => ({ ref: { current: null } }),
}))

jest.mock('../screens/ChatScreen/PersonaPickerSheet', () => ({
    usePersonaPickerState: (selector: (s: { open: () => void }) => unknown) =>
        selector({ open: mockOpenPersonaPicker }),
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatActionAnchor', () => ({
    ChatActionAnchorProvider: ({ children }: { children?: React.ReactNode }) =>
        require('react').createElement(require('react').Fragment, null, children),
}))
jest.mock('../screens/ChatScreen/ChatWindow/ChatActionOverlay', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatFooter', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatHeader', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatItem', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatJumpButton', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatModelName', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatFrame', () => ({ children }: any) =>
    require('react').createElement(require('react').Fragment, null, children)
)
jest.mock('../screens/ChatScreen/ChatWindow/ChatText', () => () => null)

jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaModelStore: {
            getState: () => ({ context: null, stopCompletion: jest.fn() }),
        },
    },
}))

jest.mock('../lib/engine/API/APIBuilder', () => ({
    buildAndSendRequest: (...args: unknown[]) => mockBuildAndSendRequest(...args),
}))

jest.mock('../lib/engine/generation/inputs', () => ({
    captureGenerationInputs: (...args: unknown[]) => mockCaptureGenerationInputs(...args),
    prepareGenerationContext: (...args: unknown[]) => mockPrepareGenerationContext(...args),
    generationContextLimit: () => 4096,
}))

jest.mock('../lib/engine/generation/service', () => ({
    runGenerationTask: (fn: () => Promise<void>) => mockRunGenerationTask(fn),
}))

jest.mock('../lib/engine/generation/lifecycle', () => ({
    finishGeneration: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../lib/engine/generation/runtime', () => ({
    beginGeneration: jest.fn((input: any) => {
        mockLastCapturedRuntime = {
            chatId: input.chatId,
            controller: new AbortController(),
            inputs: undefined,
            swipeChanges: undefined,
        }
        return { id: 99, ...input }
    }),
    getGenerationRuntime: () => mockLastCapturedRuntime,
}))

jest.mock('../lib/engine/generation/state', () => ({
    generationForChat: () => undefined,
    isActiveGeneration: () => true,
    useGenerationState: {
        getState: () => ({ generations: { 99: { id: 99, status: 'preparing', text: '' } } }),
        subscribe: jest.fn(() => () => {}),
    },
    appendGeneration: jest.fn(),
    enableGenerationInlineReasoning: jest.fn(),
    attachGenerationSwipe: jest.fn(),
    updateGeneration: jest.fn(),
}))

jest.mock('../lib/engine/generation/hooks', () => ({
    useChatGenerating: () => false,
    useCanStartGeneration: () => true,
}))

jest.mock('../lib/engine/LocalInference', () => ({
    localInference: jest.fn().mockResolvedValue(undefined),
    verifyModelLoaded: jest.fn().mockResolvedValue(true),
}))

jest.mock('../lib/engine/generation/history', () => ({
    captureHistory: jest.fn(),
}))

jest.mock('../lib/engine/summaries/actions', () => ({
    prepareAutomaticSummary: jest.fn(),
}))

jest.mock('../lib/hooks/TextFilter', () => ({
    useTextFilterStore: {
        getState: () => ({ sendFilteredText: true, filter: [] }),
    },
}))

jest.mock('../lib/engine/generation/settingsStore', () => ({
    useGenerationSettingsStore: {
        getState: () => ({ continuationPrompt: '' }),
    },
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const makeMessage = (id: number, isUser: boolean, text: string, swipeId = id * 10): ChatMessage => ({
    id,
    chat_id: 1,
    name: isUser ? 'Alice' : 'Seraphina',
    is_user: isUser,
    order: id,
    swipe_id: swipeId,
    attachments: [],
    swipes: [
        {
            id: swipeId,
            entry_id: id,
            swipe: text,
            active: true,
            send_date: new Date('2026-01-01T10:00:00Z'),
            gen_started: new Date('2026-01-01T10:00:00Z'),
            gen_finished: new Date('2026-01-01T10:00:02Z'),
            timings: null,
            token_length: null,
            reset_length: null,
        },
    ],
})

const createDefaultInputs = (messages: ChatMessage[]) => ({
    chatId: 1,
    mode: 'remote' as const,
    character: {
        id: 1,
        name: 'Seraphina',
        description: 'A brave mage.',
        personality: '',
        scenario: '',
    },
    user: { id: 2, name: 'Alice', description: 'Curious traveler.' },
    messages,
    instruct: {
        system_prompt_format: '{{system_prompt}}\n{{character_desc}}\n{{user_desc}}',
        system_prompt: 'Stay in character.',
        system_prefix: '',
        system_suffix: '',
        input_prefix: '',
        input_suffix: '',
        output_prefix: '',
        output_suffix: '',
        last_output_prefix: '',
        wrap: false,
        names: false,
        timestamp: false,
        examples: false,
        personality: false,
        scenario: false,
        hide_think_tags: true,
        use_common_stop: false,
        stop_sequence: '',
        send_images: false,
        send_audio: false,
        send_documents: false,
        user_alignment_message: '',
    },
    macros: { char: 'Seraphina', user: 'Alice' },
    samplers: { genamt: 256, max_length: 4096 },
    apiConfig: defaultTemplates[0],
    apiValues: {
        ...defaultTemplates[0].defaultValues,
        configName: defaultTemplates[0].name,
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        key: 'sk-test',
    },
    stopSequence: ['\nUser:'],
    dataSources: Promise.resolve([]),
    ephemeralSystemInstruction: undefined as string | undefined,
    trailingUserInstruction: undefined as string | undefined,
})

beforeEach(() => {
    jest.clearAllMocks()
    mockMMKVState.clear()
    mockMMKVListeners.clear()
    mockThemeColor = DefaultColorSchemes.lavenderDark
    mockBackgroundState = {
        image: undefined,
        avatarBlur: DEFAULT_AVATAR_BLUR,
        avatarDim: DEFAULT_AVATAR_DIM,
    }
    mockCharacterCard = { id: 1, name: 'Seraphina', image_id: 42, background_image: null }
    mockChatMessages = [
        makeMessage(1, true, 'Hello there!'),
        makeMessage(2, false, 'Old rejected draft', 10),
    ]
    mockLastCapturedRuntime = undefined
    useChatInputTextStore.setState({ text: '' })
    useImpersonationState.setState({ activeByChatId: {} })
    mockCaptureGenerationInputs.mockImplementation(() => createDefaultInputs(mockChatMessages))
    mockPrepareGenerationContext.mockImplementation(async (inputs: any) => ({
        character: inputs.character,
        user: inputs.user,
        instruct: inputs.instruct,
        macros: inputs.macros,
        messages: inputs.messages,
        tokenizer: async (text: string) => Math.ceil(text.length / 4),
        chatTokenizer: async () => 5,
        cache: {
            characterCounts: {
                otherParticipantName: 'Alice',
                descriptionTokens: 4,
                exampleTokens: 0,
                personalityTokens: 0,
                scenarioTokens: 0,
            },
            userCounts: {
                otherParticipantName: 'Seraphina',
                descriptionTokens: 4,
                exampleTokens: 0,
                personalityTokens: 0,
                scenarioTokens: 0,
            },
            instructCache: {
                characterName: 'Seraphina',
                userName: 'Alice',
                system_prompt_length: 4,
                system_prefix_length: 0,
                system_suffix_length: 0,
                input_prefix_length: 0,
                input_suffix_length: 0,
                output_prefix_length: 0,
                last_output_prefix_length: 0,
                output_suffix_length: 0,
                user_alignment_message_length: 0,
            },
        },
        dataSources: [],
        ephemeralSystemInstruction: inputs.ephemeralSystemInstruction,
        trailingUserInstruction: inputs.trailingUserInstruction,
    }))
})

describe('Feature 1: Character Avatar as Chat Background', () => {
    test('resolveChatBackground follows priority: avatar > per-char wallpaper > global wallpaper > solid', () => {
        expect(clampAvatarBlur(-5)).toBe(0)
        expect(clampAvatarBlur(99)).toBe(25)
        expect(clampAvatarBlur(undefined)).toBe(DEFAULT_AVATAR_BLUR)
        expect(clampAvatarDim(-10)).toBe(0)
        expect(clampAvatarDim(120)).toBe(80)
        expect(clampAvatarDim(undefined)).toBe(DEFAULT_AVATAR_DIM)

        expect(
            resolveChatBackground({
                useCharacterAvatar: true,
                characterImageId: 42,
                characterImageUri: 'file:///cards/42.png',
                characterBackgroundImage: 99,
                characterBackgroundUri: 'file:///cards/99.png',
                globalImage: 'wall.png',
                globalImageUri: 'file:///assets/wall.png',
                avatarBlur: 18,
                avatarDim: 60,
            })
        ).toEqual({
            kind: 'avatar',
            uri: 'file:///cards/42.png',
            blurRadius: 18,
            dimOpacity: 0.6,
        })

        // Invalid or failed avatar falls back to global wallpaper.
        expect(
            resolveChatBackground({
                useCharacterAvatar: true,
                characterImageId: 42,
                characterImageUri: 'file:///cards/42.png',
                avatarLoadFailed: true,
                globalImage: 'wall.png',
                globalImageUri: 'file:///assets/wall.png',
            })
        ).toEqual({ kind: 'wallpaper', uri: 'file:///assets/wall.png' })

        // Toggle OFF with global wallpaper -> wallpaper.
        expect(
            resolveChatBackground({
                useCharacterAvatar: false,
                characterImageId: 42,
                characterImageUri: 'file:///cards/42.png',
                globalImage: 'wall.png',
                globalImageUri: 'file:///assets/wall.png',
            })
        ).toEqual({ kind: 'wallpaper', uri: 'file:///assets/wall.png' })

        // Nothing active -> solid + ambient glow.
        expect(
            resolveChatBackground({
                useCharacterAvatar: true,
                characterImageId: -1,
                characterImageUri: '',
            })
        ).toEqual({ kind: 'solid' })
    })

    test('ChatWindow and ChatAppearancePreview render blurRadius, theme-aware scrim, and pointerEvents="none"', async () => {
        mockMMKVState.set(AppSettings.CharacterAvatarBackground, true)
        mockBackgroundState = { image: 'global.png', avatarBlur: 15, avatarDim: 40 }
        mockThemeColor = DefaultColorSchemes.lavenderDark

        let windowRenderer: any
        let previewRenderer: any
        await act(async () => {
            windowRenderer = create(<ChatWindow chatId={1} />)
            previewRenderer = create(<ChatAppearancePreview />)
        })

        expect(windowRenderer.root.findAllByType('LinearGradient')).toHaveLength(0)
        const rnImage = windowRenderer.root.findByType(Image)
        expect(rnImage.props.source).toEqual({ uri: 'file:///cards/42.png' })
        expect(rnImage.props.resizeMode).toBe('cover')
        expect(rnImage.props.blurRadius).toBe(15)
        expect(rnImage.parent.props.pointerEvents).toBe('none')

        const scrimView = windowRenderer.root
            .findAllByType('View')
            .find(
                (v: any) =>
                    v.props.pointerEvents === 'none' &&
                    StyleSheet.flatten(v.props.style)?.backgroundColor ===
                        withAlpha(DefaultColorSchemes.lavenderDark.neutral._100, 0.4)
            )
        expect(scrimView).toBeDefined()

        const previewImage = previewRenderer.root.findByType(Image)
        expect(previewImage.props.blurRadius).toBe(15)

        // Switching to light theme updates scrim color dynamically.
        mockThemeColor = DefaultColorSchemes.lavenderLight
        mockBackgroundState = { image: 'global.png', avatarBlur: 6, avatarDim: 65 }
        await act(async () => {
            previewRenderer.update(<ChatAppearancePreview />)
        })
        expect(previewRenderer.root.findByType(Image).props.blurRadius).toBe(6)
        const lightScrim = previewRenderer.root
            .findAllByType('View')
            .find(
                (v: any) =>
                    v.props.pointerEvents === 'none' &&
                    StyleSheet.flatten(v.props.style)?.backgroundColor ===
                        withAlpha(DefaultColorSchemes.lavenderLight.neutral._100, 0.65)
            )
        expect(lightScrim).toBeDefined()

        await act(async () => {
            windowRenderer.unmount()
            previewRenderer.unmount()
        })
    })
})

describe('Feature 2: ChatInputOptions Persona & Impersonate', () => {
    test('ChatInputOptions removes Chat History, adds Persona + Impersonate, and fixes duplicate paper-clip', () => {
        let renderer: any
        act(() => {
            renderer = create(<ChatInputOptions disabled={false} />)
        })
        const buttons = renderer.root.findAllByType('ContextMenuButton')
        const rows = buttons.map((b: any) => ({ label: b.props.label, icon: b.props.icon }))

        expect(rows.some((r: any) => r.label === 'chat.input.actions.chatHistory')).toBe(false)
        expect(rows).toEqual([
            { label: 'chat.input.actions.mainMenu', icon: 'left' },
            { label: 'chat.input.actions.persona', icon: 'user' },
            { label: 'chat.input.actions.impersonate', icon: 'highlight' },
            { label: 'summary.title', icon: 'file-text' },
            { label: 'chat.input.actions.authorNotes', icon: 'book' },
            { label: 'chat.input.actions.editCharacter', icon: 'edit' },
        ])
        expect(rows.filter((r: any) => r.icon === 'paper-clip')).toHaveLength(0)

        const personaBtn = buttons.find((b: any) => b.props.label === 'chat.input.actions.persona')
        act(() => personaBtn.props.onPress())
        expect(mockOpenPersonaPicker).toHaveBeenCalledTimes(1)

        act(() => renderer.unmount())
    })

    test('buildImpersonationInstruction treats non-empty draft as direction and cleanImpersonatedDraft strips think + persona prefix', () => {
        const emptyPrompt = buildImpersonationInstruction('Alice', '   ')
        expect(emptyPrompt).toContain("{{user}}'s perspective (Alice)")
        expect(emptyPrompt).toContain('no "Alice:" prefix')

        const directedPrompt = buildImpersonationInstruction('Alice', 'Politely decline and leave')
        expect(directedPrompt).toContain('Politely decline and leave')
        expect(directedPrompt).toContain('Do not treat these instructions as verbatim started dialogue')

        expect(
            cleanImpersonatedDraft('<think>internal plan</think>\nAlice: "Wait—time: now."', 'Alice', {
                trimEnd: true,
            })
        ).toBe('"Wait—time: now."')
        expect(cleanImpersonatedDraft('{{user}}: Hey there', 'Alice', { trimEnd: true })).toBe(
            'Hey there'
        )
        expect(cleanImpersonatedDraft('alice :  *smiles* Hello.', 'Alice', { trimEnd: true })).toBe(
            '*smiles* Hello.'
        )
    })

    test('impersonateUser writes draft into composer without DB inserts and restores previousDraft on failure/abort', async () => {
        useChatInputTextStore.setState({ text: 'Act shy' })

        // Error before usable text arrives restores previousDraft.
        mockBuildAndSendRequest.mockImplementationOnce((params: any) => ({
            abort: jest.fn(),
            done: Promise.resolve().then(() => params.stopGenerating('failed')),
        }))
        const failed = await impersonateUser(1)
        expect(failed).toBe(false)
        expect(mockCreateTurn).not.toHaveBeenCalled()
        expect(useChatInputTextStore.getState().text).toBe('Act shy')

        // Success strips <think> and exact leading persona prefix, adds char stop, never writes DB.
        mockBuildAndSendRequest.mockImplementationOnce((params: any) => {
            expect(params.stopSequence).toContain('\nSeraphina:')
            expect(params.trailingUserInstruction).toContain('Act shy')
            return {
                abort: jest.fn(),
                done: Promise.resolve().then(() => {
                    params.onData({ type: 'text', content: '<think>plan</think>' })
                    params.onData({ type: 'text', content: 'Alice: *blushes* Maybe later.' })
                    params.stopGenerating('completed')
                }),
            }
        })
        const ok = await impersonateUser(1)
        expect(ok).toBe(true)
        expect(mockCreateTurn).not.toHaveBeenCalled()
        expect(useChatInputTextStore.getState().text).toBe('*blushes* Maybe later.')

        // Abort before usable text restores previousDraft.
        useChatInputTextStore.setState({ text: 'Keep me' })
        mockBuildAndSendRequest.mockImplementationOnce((params: any) => ({
            abort: jest.fn(),
            done: Promise.resolve().then(() => params.stopGenerating('cancelled')),
        }))
        const aborted = await impersonateUser(1)
        expect(aborted).toBe(false)
        expect(useChatInputTextStore.getState().text).toBe('Keep me')
    })

    test('trailingUserInstruction merges cleanly with consecutive user turns via sanitizeOutboundMessages', async () => {
        const inputs = createDefaultInputs([makeMessage(1, true, 'Hey!')])
        const context = await mockPrepareGenerationContext(inputs)
        const payload = await buildChatCompletionContext({
            ...context,
            apiConfig: inputs.apiConfig,
            apiValues: inputs.apiValues,
            maxLength: 4096,
            trailingUserInstruction: buildImpersonationInstruction('Alice', ''),
        })
        const sanitized = sanitizeOutboundMessages(payload!, {
            assistantRole: 'assistant',
            contentName: 'content',
        })
        expect(sanitized.at(-1)?.role).toBe('user')
        expect(String(sanitized.at(-1)?.content)).toContain('Hey!\n\n[Impersonation Task:')
    })
})

describe('Feature 3: Custom Instruction Sheet on Regenerate', () => {
    test('toggleRegenerateInstruction combines and toggles chips cleanly', () => {
        const one = toggleRegenerateInstruction('', 'Make the reply shorter and more concise.')
        expect(one).toBe('Make the reply shorter and more concise.')
        const two = toggleRegenerateInstruction(one, 'Include more dialogue.')
        expect(two).toBe('Make the reply shorter and more concise.\nInclude more dialogue.')
        const backToOne = toggleRegenerateInstruction(two, 'Make the reply shorter and more concise.')
        expect(backToOne).toBe('Include more dialogue.')
    })

    test('RegenerateSheet handles chips, clear button, Cancel, empty confirm, and custom confirm', () => {
        const onClose = jest.fn()
        const onConfirm = jest.fn()
        let renderer: any
        act(() => {
            renderer = create(<RegenerateSheet visible onClose={onClose} onConfirm={onConfirm} />)
        })

        const findButton = (label: string) =>
            renderer.root
                .findAllByProps({ accessibilityRole: 'button' })
                .find((n: any) =>
                    n.findAllByType(Text).some((t: any) => t.props.children === label)
                )

        // Empty regenerate passes undefined.
        act(() => findButton('Regenerate').props.onPress())
        expect(onConfirm).toHaveBeenCalledWith(undefined)
        expect(onClose).toHaveBeenCalledTimes(1)

        // Toggle two chips, clear, then re-toggle and confirm.
        onConfirm.mockClear()
        onClose.mockClear()
        act(() => findButton('Shorter').props.onPress())
        act(() => findButton('More dialogue').props.onPress())

        const input = renderer.root.findByType(TextInput)
        expect(input.props.value).toBe('Make the reply shorter and more concise.\nInclude more dialogue.')
        expect(StyleSheet.flatten(input.props.style).fontFamily).toBe('TestCustomFont')

        const clearBtn = renderer.root.findByProps({ accessibilityLabel: 'Clear' })
        act(() => clearBtn.props.onPress())
        expect(renderer.root.findByType(TextInput).props.value).toBe('')

        // Cancel closes without invoking onConfirm.
        act(() => findButton('Cancel').props.onPress())
        expect(onClose).toHaveBeenCalledTimes(1)
        expect(onConfirm).not.toHaveBeenCalled()

        act(() => findButton('Shorter').props.onPress())
        act(() => findButton('Regenerate').props.onPress())
        expect(onConfirm).toHaveBeenCalledWith('Make the reply shorter and more concise.')

        act(() => renderer.unmount())
    })

    test('ChatSwipes opens RegenerateSheet on tap; empty runs normal regen, instruction runs fresh guided regen', async () => {
        let renderer: any
        act(() => {
            renderer = create(
                <ChatSwipes isGenerating={false} isGreeting={false} swipe={mockActiveSwipe} />
            )
        })

        const retweetBtn = renderer.root
            .findAllByType('IconButton')
            .find((b: any) => b.props.iconName === 'retweet')
        act(() => retweetBtn.props.onPress())
        expect(renderer.root.findByType(RegenerateSheet)).toBeDefined()

        await regenerateResponse(mockActiveSwipe, true)
        expect(mockLastCapturedRuntime.inputs.ephemeralSystemInstruction).toBeUndefined()
        expect(mockLastCapturedRuntime.swipeChanges.resetLength).toBe(4)

        await regenerateResponse(mockActiveSwipe, true, 'More dramatic tone')
        expect(mockLastCapturedRuntime.inputs.ephemeralSystemInstruction).toBe(
            formatRegenerateInstruction('More dramatic tone')
        )
        expect(mockLastCapturedRuntime.swipeChanges.resetLength).toBeNull()
        const replacedSwipe = mockLastCapturedRuntime.inputs.messages
            .flatMap((m: ChatMessage) => m.swipes)
            .find((s: any) => s.id === mockActiveSwipe.id)
        expect(replacedSwipe.swipe).toBe('')

        act(() => renderer.unmount())
    })

    test('ephemeralSystemInstruction excludes rejected swipe and does not leak to the next turn', async () => {
        const guidedInputs = createDefaultInputs([
            makeMessage(1, true, 'Tell me what happened.'),
            makeMessage(2, false, '', 10), // rejected swipe cleared
        ])
        guidedInputs.ephemeralSystemInstruction = formatRegenerateInstruction('Keep it brief')
        const guidedCtx = await mockPrepareGenerationContext(guidedInputs)
        const guidedPayload = await buildChatCompletionContext({
            ...guidedCtx,
            apiConfig: guidedInputs.apiConfig,
            apiValues: guidedInputs.apiValues,
            maxLength: 4096,
        })
        expect(String(guidedPayload![0].content)).toContain('Keep it brief')
        expect(guidedPayload!.some((m) => String(m.content).includes('Old rejected draft'))).toBe(
            false
        )

        // Next turn without ephemeralSystemInstruction omits it cleanly.
        const nextInputs = createDefaultInputs([
            makeMessage(1, true, 'Tell me what happened.'),
            makeMessage(2, false, 'Short new reply.', 10),
            makeMessage(3, true, 'Go on.'),
        ])
        const nextCtx = await mockPrepareGenerationContext(nextInputs)
        const nextPayload = await buildChatCompletionContext({
            ...nextCtx,
            apiConfig: nextInputs.apiConfig,
            apiValues: nextInputs.apiValues,
            maxLength: 4096,
        })
        expect(String(nextPayload![0].content)).not.toContain('Keep it brief')
    })
})
