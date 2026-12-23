import fs from 'fs'
import path from 'path'
import React, { act } from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'

import ChatAppearancePreview from '../components/settings/ChatAppearancePreview'
import { GlassSurface } from '../components/views/GlassSurface'
import { exportPreferences } from '../lib/backup/policy'
import { readPreferences } from '../lib/backup/preferences'
import { AppSettings, AppSettingsDefault } from '../lib/constants/appSettings'
import { MarkdownStyle } from '../lib/markdown/Markdown'
import type { ChatMessage } from '../lib/state/chat/types'
import { getGlassSurfaceStyle, getGlassSurfaceTokens, withAlpha } from '../lib/theme/contrast'
import AppearanceSettings from '../screens/AppSettingsScreen/AppearanceSettings'
import ChatScreen from '../screens/ChatScreen'
import ChatInput from '../screens/ChatScreen/ChatInput'
import ChatInputOptions from '../screens/ChatScreen/ChatInput/ChatInputOptions'
import ChatBubble from '../screens/ChatScreen/ChatWindow/ChatBubble'
import ChatFrame from '../screens/ChatScreen/ChatWindow/ChatFrame'
import ChatReasoning from '../screens/ChatScreen/ChatWindow/ChatReasoning'
import ChatText from '../screens/ChatScreen/ChatWindow/ChatText'

const mockMMKVState = new Map<string, boolean>()
const mockMMKVListeners = new Set<() => void>()
const mockSetMMKV = jest.fn((key: string, value: boolean) => {
    mockMMKVState.set(key, value)
    mockMMKVListeners.forEach((listener) => listener())
})
let mockComposerText = ''
let mockActiveProviderAvailable = true
let mockIsGenerating = false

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
            return [value, (next: boolean) => mockSetMMKV(key, next)]
        },
    }
})

jest.mock('expo-system-ui', () => ({
    setBackgroundColorAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-router', () => ({
    router: { push: jest.fn(), back: jest.fn() },
    useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}))

jest.mock('expo-crypto', () => ({
    randomUUID: () => 'uuid-1',
}))

jest.mock('expo-image', () => ({
    Image: (props: object) => require('react').createElement('ExpoImage', props),
    ImageBackground: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('ExpoImageBackground', props, children),
}))

jest.mock('expo-image-picker', () => ({
    launchImageLibraryAsync: jest.fn(),
    requestMediaLibraryPermissionsAsync: jest.fn(),
}))

jest.mock('expo-clipboard', () => ({
    setStringAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-linear-gradient', () => ({
    LinearGradient: (props: object) => require('react').createElement('LinearGradient', props),
}))

jest.mock('ratex-react-native', () => ({
    RaTeXView: (props: object) => require('react').createElement('RaTeXView', props),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}))

jest.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('SafeAreaView', props, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 16, left: 0, right: 0 }),
}))

jest.mock('react-native-keyboard-controller', () => ({
    useReanimatedKeyboardAnimation: () => ({ height: { value: 0 } }),
}))

jest.mock('react-native-reanimated', () => {
    const ReactModule = require('react')
    return {
        __esModule: true,
        default: {
            View: (props: object) => ReactModule.createElement('AnimatedView', props),
            FlatList: (props: object) => ReactModule.createElement('AnimatedFlatList', props),
            createAnimatedComponent: (Component: React.ComponentType<any>) => {
                const Wrapped = (props: any) => ReactModule.createElement(Component, props)
                Wrapped.displayName = `Animated(${Component.displayName || Component.name || 'Component'})`
                return Wrapped
            },
        },
        BounceIn: {},
        FadeIn: { duration: jest.fn() },
        FadeInDown: {
            duration: jest.fn(() => ({
                springify: jest.fn(() => ({ damping: jest.fn(() => ({ stiffness: jest.fn() })) })),
            })),
        },
        FadeOut: { duration: jest.fn() },
        LinearTransition: {},
        ZoomOut: { duration: jest.fn() },
        useSharedValue: (value: unknown) => ({ value, set: jest.fn() }),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        withSpring: (value: unknown) => value,
    }
})

jest.mock('../lib/animations/transitions', () => ({
    XAxisOnlyTransition: {},
}))

jest.mock('../lib/theme/ThemeManager', () => {
    const themeColor = {
        name: 'Test Dark',
        mode: 'dark',
        shadow: { color: '#000000', opacity: 0.4 },
        primary: { _100: '#334477', _300: '#4455aa', _500: '#5566ff', _800: '#3344cc' },
        neutral: { _100: '#111111', _200: '#222222', _300: '#333333', _400: '#444444' },
        text: {
            _100: '#ffffff',
            _200: '#eeeeee',
            _400: '#aaaaaa',
            _500: '#888888',
            _700: '#666666',
        },
        error: { _500: '#dd3333' },
        chat: {
            text: '#ffffff',
            metadata: '#aaaaaa',
            user: { background: '#222244', border: '#444466' },
            character: { background: '#181818', border: '#383838' },
            section: {
                headerBackground: '#202020',
                headerText: '#ffffff',
                background: '#161616',
                border: '#333333',
            },
            markdown: {
                quote: '#eeddcc',
                emphasis: '#dddddd',
                blockquote: { background: '#222222', border: '#555555', text: '#cccccc' },
                inlineCode: { text: '#ffffff', background: '#2a2a2a' },
                codeBlock: {
                    text: '#ffffff',
                    background: '#1e1e1e',
                    headerBackground: '#2b2b2b',
                    headerText: '#cccccc',
                },
                table: {
                    border: '#444444',
                    headerBackground: '#252525',
                    background: '#1b1b1b',
                },
                link: '#66aaff',
            },
        },
    }
    return {
        ThemePreview: ({ children }: { children: React.ReactNode }) =>
            require('react').createElement(require('react').Fragment, null, children),
        Theme: {
            resolveColor: () => themeColor,
            useColorState: () => ({
                useSystemDarkMode: false,
                colorName: 'Test Dark',
                lightColorName: 'Test Light',
                darkColorName: 'Test Dark',
                customColors: [],
            }),
            useTheme: () => ({
                color: themeColor,
                spacing: { s: 4, sm: 6, m: 8, l: 12, xl: 16 },
                borderRadius: { m: 8, l: 12, xl: 16, xl3: 32 },
                fontSize: { s: 12, l: 16 },
            }),
        },
    }
})

jest.mock('../lib/state/ChatStyle', () => ({
    ChatStyle: {
        SIZES: ['s', 'm', 'l', 'xl', '2xl'],
        WEIGHTS: ['thin', 'normal', 'bold', 'bolder'],
        MIN_FONT_SIZE: 8,
        sizeModifierMap: { s: -2, m: 0, l: 2, xl: 4, '2xl': 6 },
        weightModifierMap: { thin: -100, normal: 0, bold: 100, bolder: 200 },
        useChatStyle: () => ({
            fontSize: 'm',
            textWeight: 'normal',
            setFontSize: jest.fn(),
            setTextWeight: jest.fn(),
        }),
    },
}))

jest.mock('../lib/hooks/TextFilter', () => ({
    useTextFilter: (value: string) => ({ result: value, found: false }),
}))

jest.mock('../lib/hooks/ActiveProvider', () => ({
    useActiveProvider: () => ({ available: mockActiveProviderAvailable, mode: 'remote' }),
}))

jest.mock('../lib/hooks/UnfocusTextInput', () => ({
    useUnfocusTextInput: () => require('react').useRef(null),
}))

jest.mock('../lib/audio/useAudioAttachmentPicker', () => ({
    useAudioAttachmentPicker: () => ({ pickAudio: jest.fn(), isPreparingAudio: false }),
}))

jest.mock('../lib/engine/generation/hooks', () => ({
    useChatGenerating: () => mockIsGenerating,
    useCanStartGeneration: () => true,
    useSwipeGeneration: () => undefined,
}))

jest.mock('../lib/engine/generation/lifecycle', () => ({
    finishGeneration: jest.fn(),
}))

jest.mock('../components/text/AnimatedEllipsis', () => ({
    __esModule: true,
    default: () => require('react').createElement('AnimatedEllipsis'),
}))

jest.mock('../lib/engine/generation/runtime', () => ({
    abortGeneration: jest.fn(),
}))

jest.mock('../lib/engine/Inference', () => ({
    submitMessage: jest.fn().mockResolvedValue(true),
}))

jest.mock('../lib/engine/impersonate', () => ({
    impersonateUser: jest.fn().mockResolvedValue(true),
    abortImpersonation: jest.fn().mockResolvedValue(undefined),
    useImpersonating: () => false,
}))

jest.mock('../lib/state/AppMode', () => ({
    useAppMode: () => ({ appMode: 'remote' }),
}))

jest.mock('../lib/state/BackgroundImage', () => ({
    useBackgroundStore: (selector: (s: { image?: string }) => unknown) => selector({}),
}))

jest.mock('../lib/state/characters', () => ({
    Characters: {
        useCharacterState: (
            selector: (s: {
                id?: number
                unloadCard: () => void
                card?: { name?: string; image_id?: number; background_image?: string }
            }) => unknown
        ) =>
            selector({
                id: 1,
                unloadCard: jest.fn(),
                card: { name: 'Char', image_id: 1 },
            }),
        useUserStore: (
            selector: (s: { id?: number; card?: { name?: string; image_id?: number } }) => unknown
        ) => selector({ id: 2, card: { name: 'User', image_id: 2 } }),
        getCardImageUri: (id: number | string) => `file:///card/${id}.png`,
    },
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChat: () => ({
            chatId: 1,
            setId: jest.fn(),
            resetId: jest.fn(),
            scrollData: undefined,
        }),
        useChatState: (selector: (s: { id?: number }) => unknown) => selector({ id: 1 }),
    },
}))

jest.mock('../lib/state/components/AvatarViewer', () => ({
    useAvatarViewerStore: (selector: (s: { setShow: () => void }) => unknown) =>
        selector({ setShow: jest.fn() }),
}))

jest.mock('../lib/state/components/ChatControls', () => ({
    useChatActionsState: (selector: (s: { setActiveIndex: () => void }) => unknown) =>
        selector({ setActiveIndex: jest.fn() }),
    useChatControlLayoutState: (selector: (s: { setInputHeight: () => void }) => unknown) =>
        selector({ setInputHeight: jest.fn() }),
}))

jest.mock('../lib/state/components/ChatInput', () => ({
    useChatInputTextStore: (
        selector: (s: {
            text: string
            setText: (next: string) => void
            clearSubmittedText: () => void
        }) => unknown
    ) =>
        selector({
            text: mockComposerText,
            setText: (next: string) => {
                mockComposerText = next
            },
            clearSubmittedText: jest.fn(),
        }),
}))

jest.mock('../lib/summaries/panelState', () => ({
    useSummaryPanelState: (selector: (s: { open: () => void }) => unknown) =>
        selector({ open: jest.fn() }),
}))

jest.mock('../lib/state/Logger', () => ({
    Logger: { info: jest.fn(), infoToast: jest.fn(), errorToast: jest.fn(), error: jest.fn() },
}))

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
    FileUtils: { pickText: jest.fn() },
}))

jest.mock('../screens/ChatScreen/AuthorNote', () => ({
    __esModule: true,
    default: () => null,
    useAuthorNoteState: () => ({ ref: { current: null } }),
}))

jest.mock('../screens/ChatScreen/PersonaPickerSheet', () => ({
    __esModule: true,
    default: () => null,
    usePersonaPickerState: (selector: (s: { open: () => void }) => unknown) =>
        selector({ open: jest.fn() }),
}))

jest.mock('../screens/ChatScreen/AuthorNote/AuthorNoteEditor', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow', () => ({
    __esModule: true,
    default: () => require('react').createElement('ChatWindowMock'),
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatEditor', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatsDrawer', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatNotices', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/Summaries', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/AvatarViewer', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/HeaderButton', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/Notice', () => ({
    NoticeStack: ({ children }: { children?: React.ReactNode }) =>
        require('react').createElement(require('react').Fragment, null, children),
}))

jest.mock('../components/views/OperationNotices', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/SettingsDrawer', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/downloads/DownloadNotice', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/guides/GuideHost', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatActionAnchor', () => ({
    useMessageActionAnchor: () => require('react').useRef(null),
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatAttachments', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatSwipes', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('@react-native-vector-icons/ant-design/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('AntDesign', props),
}))

jest.mock('@react-native-vector-icons/material-icons/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('MaterialIcons', props),
}))

jest.mock('@react-native-vector-icons/octicons/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('Octicons', props),
}))

jest.mock('../components/buttons/IconButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('IconButton', props),
}))

jest.mock('../components/buttons/ThemedButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('ThemedButton', props),
}))

jest.mock('../components/input/HorizontalSelector', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('HorizontalSelector', props),
}))

jest.mock('../components/input/ThemedSwitchRow', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('ThemedSwitchRow', props),
}))

jest.mock('../components/settings/ThemePicker', () => ({
    __esModule: true,
    default: () => require('react').createElement('ThemePicker'),
}))

jest.mock('../screens/AppSettingsScreen/StyleSettings', () => ({
    __esModule: true,
    default: () => require('react').createElement('StyleSettings'),
}))

jest.mock('../components/text/SectionTitle', () => ({
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) =>
        require('react').createElement('SectionTitle', null, children),
}))

jest.mock('../components/text/TText', () => ({
    __esModule: true,
    default: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('TText', props, children),
}))

jest.mock('../components/views/Avatar', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('Avatar', props),
}))

jest.mock('../components/views/BottomSheet', () => ({
    useBottomSheetRef: () => ({ current: null }),
}))

jest.mock('../components/views/CameraSheet', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/media/AudioRecordingSheet', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/media/AudioAttachment', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/Alert', () => ({
    __esModule: true,
    default: { alert: jest.fn() },
}))

jest.mock('../components/views/ThemedSpinner', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/HeaderTitle', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('HeaderTitle', props),
}))

jest.mock('../components/views/Drawer', () => ({
    __esModule: true,
    default: {
        ID: { SETTINGS: 'settings', CHATLIST: 'chats' },
        Gesture: ({ children }: { children?: React.ReactNode }) =>
            require('react').createElement(require('react').Fragment, null, children),
        Button: (props: object) => require('react').createElement('DrawerButton', props),
        useDrawerStore: (
            selector: (s: { values: Record<string, boolean>; setShow: () => void }) => unknown
        ) => selector({ values: {}, setShow: jest.fn() }),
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
    const ContextMenu = ({ children }: { children?: React.ReactNode }) =>
        ReactModule.createElement('ContextMenu', null, children)
    ContextMenu.Trigger = ({
        children,
        ...props
    }: {
        children?: React.ReactNode
        [key: string]: unknown
    }) => ReactModule.createElement('ContextMenuTrigger', props, children)
    ContextMenu.Body = ({ children }: { children?: React.ReactNode }) =>
        ReactModule.createElement('ContextMenuBody', null, children)
    ContextMenu.Button = (props: object) => ReactModule.createElement('ContextMenuButton', props)
    ContextMenu.Divider = () => ReactModule.createElement('ContextMenuDivider')
    return { __esModule: true, default: ContextMenu }
})

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const createEntry = (isUser: boolean): ChatMessage => ({
    id: isUser ? 10 : 11,
    chat_id: 1,
    name: isUser ? 'User' : 'Assistant',
    is_user: isUser,
    order: 0,
    swipe_id: isUser ? 100 : 101,
    attachments: [],
    swipes: [
        {
            id: isUser ? 100 : 101,
            entry_id: isUser ? 10 : 11,
            swipe: isUser ? 'Hello **user**' : 'Hello **assistant**',
            active: true,
            send_date: new Date(2025, 0, 1, 10, 24),
            gen_started: new Date(2025, 0, 1, 10, 24),
            gen_finished: new Date(2025, 0, 1, 10, 25),
            timings: null,
            token_length: null,
            reset_length: null,
            reasoning: isUser
                ? undefined
                : {
                      swipe_id: 101,
                      reset_length: null,
                      content: 'Reasoning detail',
                  },
        },
    ],
})

beforeEach(() => {
    mockMMKVState.clear()
    mockMMKVListeners.clear()
    mockSetMMKV.mockClear()
    mockComposerText = ''
    mockActiveProviderAvailable = true
    mockIsGenerating = false
})

test('TransparentChatUI and TransparentChatInput default to false, use settings-* prefix, and export independently in preferences', () => {
    expect(AppSettings.TransparentChatUI).toBe('settings-transparent-chat-ui')
    expect(AppSettings.TransparentChatInput).toBe('settings-transparent-chat-input')
    expect(AppSettingsDefault[AppSettings.TransparentChatUI]).toBe(false)
    expect(AppSettingsDefault[AppSettings.TransparentChatInput]).toBe(false)

    const values = new Map<string, string | boolean>([
        [AppSettings.TransparentChatUI, true],
        [AppSettings.TransparentChatInput, false],
    ])
    const prefs = readPreferences({
        getAllKeys: () => [...values.keys()],
        getString: (k) =>
            typeof values.get(k) === 'string' ? (values.get(k) as string) : undefined,
        getBoolean: (k) =>
            typeof values.get(k) === 'boolean' ? (values.get(k) as boolean) : undefined,
        set: (k, v) => values.set(k, v as string | boolean),
        clearAll: () => values.clear(),
    })
    expect(prefs[AppSettings.TransparentChatUI]).toBe(true)
    expect(prefs[AppSettings.TransparentChatInput]).toBe(false)
    expect(exportPreferences(prefs, false)[AppSettings.TransparentChatUI]).toBe(true)
    expect(exportPreferences(prefs, false)[AppSettings.TransparentChatInput]).toBe(false)
})

test('all locale files include transparentChatUI and transparentChatInput keys with accurate labels', () => {
    const localesDir = path.join(__dirname, '../i18n/locales')
    for (const locale of ['en', 'id', 'ru', 'zh']) {
        const settingsJson = JSON.parse(
            fs.readFileSync(path.join(localesDir, locale, 'settings.json'), 'utf8')
        )
        for (const key of [
            'settings.appearance.transparentChatUI',
            'settings.appearance.transparentChatUIDescription',
            'settings.appearance.transparentChatInput',
            'settings.appearance.transparentChatInputDescription',
        ]) {
            expect(typeof settingsJson[key]).toBe('string')
            expect(settingsJson[key].length).toBeGreaterThan(0)
        }
    }

    const enSettings = JSON.parse(
        fs.readFileSync(path.join(localesDir, 'en', 'settings.json'), 'utf8')
    )
    expect(enSettings['settings.appearance.transparentChatUI']).toBe('Transparent Chat Bubbles')
    expect(enSettings['settings.appearance.transparentChatUIDescription']).toBe(
        'Make message bubble backgrounds 100% transparent so the chat background shows through.'
    )
    expect(enSettings['settings.appearance.transparentChatUIDescription']).not.toContain('input')
    expect(enSettings['settings.appearance.transparentChatInput']).toBe('Transparent Message Input')
    expect(enSettings['settings.appearance.transparentChatInputDescription']).toBe(
        'Make the bottom message input pill, send button, and bottom fade gradient 100% transparent so the chat background shows through.'
    )
})

test('AppearanceSettings renders independent toggles for Transparent Chat Bubbles and Transparent Message Input', async () => {
    mockMMKVState.set(AppSettings.TransparentChatUI, false)
    mockMMKVState.set(AppSettings.TransparentChatInput, false)
    let renderer: ReturnType<typeof create>
    await act(async () => {
        renderer = create(<AppearanceSettings />)
    })

    const switches = renderer!.root.findAllByType('ThemedSwitchRow')
    const bubbleSwitch = switches.find(
        (node: any) => node.props.label === 'settings.appearance.transparentChatUI'
    )
    const inputSwitch = switches.find(
        (node: any) => node.props.label === 'settings.appearance.transparentChatInput'
    )
    expect(bubbleSwitch).toBeDefined()
    expect(bubbleSwitch!.props.description).toBe('settings.appearance.transparentChatUIDescription')
    expect(bubbleSwitch!.props.value).toBe(false)

    expect(inputSwitch).toBeDefined()
    expect(inputSwitch!.props.description).toBe(
        'settings.appearance.transparentChatInputDescription'
    )
    expect(inputSwitch!.props.value).toBe(false)

    await act(async () => {
        bubbleSwitch!.props.onChangeValue(true)
    })
    expect(mockSetMMKV).toHaveBeenCalledWith(AppSettings.TransparentChatUI, true)
    expect(mockMMKVState.get(AppSettings.TransparentChatInput)).toBe(false)

    await act(async () => {
        inputSwitch!.props.onChangeValue(true)
    })
    expect(mockSetMMKV).toHaveBeenCalledWith(AppSettings.TransparentChatInput, true)

    await act(async () => renderer!.unmount())
})

test('ChatBubble, wide ChatFrame, ChatReasoning, and Markdown body become transparent when TransparentChatUI is true', async () => {
    for (const isUser of [true, false]) {
        const entry = createEntry(isUser)

        mockMMKVState.set(AppSettings.TransparentChatUI, false)
        let opaqueRenderer: ReturnType<typeof create>
        await act(async () => {
            opaqueRenderer = create(
                <ChatBubble
                    index={0}
                    isGenerating={false}
                    isLastMessage={false}
                    isGreeting={false}
                    entry={entry}
                />
            )
        })
        const opaqueStyle = StyleSheet.flatten(
            opaqueRenderer!.root
                .findAllByProps({ collapsable: false })
                .find((node: any) => typeof node.props.onPressIn === 'function')!.props.style
        )
        expect(opaqueStyle.backgroundColor).toBe(isUser ? '#222244' : '#181818')
        expect(opaqueStyle.borderWidth).toBe(1)

        mockMMKVState.set(AppSettings.TransparentChatUI, true)
        let transparentRenderer: ReturnType<typeof create>
        await act(async () => {
            transparentRenderer = create(
                <ChatFrame index={1} entry={entry} isGenerating={false}>
                    <ChatBubble
                        index={0}
                        isGenerating={false}
                        isLastMessage={false}
                        isGreeting={false}
                        entry={entry}
                    />
                </ChatFrame>
            )
        })

        const bubblePressable = transparentRenderer!.root
            .findAllByProps({ collapsable: false })
            .find((node: any) => typeof node.props.onPressIn === 'function')!
        const bubbleStyle = StyleSheet.flatten(bubblePressable.props.style)
        expect(bubbleStyle.backgroundColor).toBe('transparent')
        expect(bubbleStyle.borderColor).toBe('transparent')
        expect(bubbleStyle.borderWidth).toBe(0)
        expect(bubbleStyle.elevation).toBe(0)
        expect(bubbleStyle.shadowOpacity).toBe(0)
        expect(bubbleStyle.boxShadow).toEqual([])

        // Avatars, sender name, timestamp, and selectable Markdown text remain intact.
        expect(transparentRenderer!.root.findAllByType('Avatar')).toHaveLength(1)
        const textNodes = transparentRenderer!.root.findAllByType(Text)
        expect(textNodes.some((n: any) => n.props.children === entry.name)).toBe(true)
        expect(
            textNodes.some(
                (n: any) => n.props.children === entry.swipes[0].gen_finished.toLocaleTimeString()
            )
        ).toBe(true)
        expect(textNodes.some((n: any) => n.props.selectable === true)).toBe(true)

        await act(async () => {
            opaqueRenderer!.unmount()
            transparentRenderer!.unmount()
        })
    }

    // Wide mode frame & reasoning accordion also clear their backgrounds.
    mockMMKVState.set(AppSettings.WideChatMode, true)
    mockMMKVState.set(AppSettings.TransparentChatUI, true)
    const assistantEntry = createEntry(false)
    let wideRenderer: ReturnType<typeof create>
    await act(async () => {
        wideRenderer = create(
            <ChatFrame index={1} entry={assistantEntry} isGenerating={false}>
                <ChatText
                    swipeText={assistantEntry.swipes[0].swipe}
                    reasoning={assistantEntry.swipes[0].reasoning?.content}
                />
            </ChatFrame>
        )
    })
    const wideFrameView = wideRenderer!.root.findAllByType('View')[0]
    expect(StyleSheet.flatten(wideFrameView.props.style).backgroundColor).toBe('transparent')

    const MarkdownProbe = () => {
        const mdStyle = MarkdownStyle.useMarkdownStyle()
        return require('react').createElement('MarkdownStyleProbe', { bodyStyle: mdStyle.body })
    }
    let mdProbeRenderer: ReturnType<typeof create>
    await act(async () => {
        mdProbeRenderer = create(<MarkdownProbe />)
    })
    expect(
        StyleSheet.flatten(mdProbeRenderer!.root.findByType('MarkdownStyleProbe').props.bodyStyle)
            .backgroundColor
    ).toBe('transparent')
    await act(async () => mdProbeRenderer!.unmount())

    let reasoningRenderer: ReturnType<typeof create>
    await act(async () => {
        reasoningRenderer = create(<ChatReasoning content="Thought" />)
    })
    const headerPressable = reasoningRenderer!.root.find(
        (node: any) => typeof node.props?.onPress === 'function'
    )
    expect(StyleSheet.flatten(headerPressable.props.style).backgroundColor).toBe('transparent')
    await act(async () => headerPressable.props.onPress())
    const accordionBody = reasoningRenderer!.root
        .findAllByType('View')
        .find((node: any) => StyleSheet.flatten(node.props.style)?.borderWidth === 2)!
    expect(StyleSheet.flatten(accordionBody.props.style).backgroundColor).toBe('transparent')

    await act(async () => {
        wideRenderer!.unmount()
        reasoningRenderer!.unmount()
    })
})

test('ChatInput, ChatInputOptions, and ChatAppearancePreview follow TransparentChatInput independently and style empty vs filled send button', async () => {
    // When TransparentChatInput is false (even if TransparentChatUI is true), pill renders frosted glass with non-collapsing flex and frosted empty send button.
    mockMMKVState.set(AppSettings.TransparentChatUI, true)
    mockMMKVState.set(AppSettings.TransparentChatInput, false)
    let frostedRenderer: ReturnType<typeof create>
    await act(async () => {
        frostedRenderer = create(<ChatInput />)
    })
    const frostedInput = frostedRenderer!.root.findByType(TextInput)
    expect(StyleSheet.flatten(frostedInput.props.style)).toMatchObject({
        flex: 1,
        minWidth: 0,
    })
    const frostedPillView = frostedRenderer!.root.findAllByType('View').find((node: any) => {
        const flat = StyleSheet.flatten(node.props.style)
        return flat?.minHeight === 48 && flat?.overflow === 'hidden'
    })
    expect(frostedPillView).toBeDefined()
    expect(StyleSheet.flatten(frostedPillView!.props.style)).toMatchObject({
        backgroundColor: 'rgba(34, 34, 34, 0.82)',
        borderWidth: 1,
        borderRadius: 24,
        minWidth: 0,
    })
    const frostedEmptySendIcon = frostedRenderer!.root.findByProps({ name: 'arrow-up' })
    let frostedSendButton = frostedEmptySendIcon.parent
    while (frostedSendButton && typeof frostedSendButton.props.onPress !== 'function') {
        frostedSendButton = frostedSendButton.parent
    }
    expect(StyleSheet.flatten(frostedSendButton!.props.style)).toMatchObject({
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: 'transparent',
    })
    // GlassSurface inner shell holds the frosted background for empty state
    const frostedShells = frostedRenderer!.root.findAllByType('View').filter((node: any) => {
        const flat = StyleSheet.flatten(node.props.style)
        return flat?.borderRadius === 24 && flat?.overflow === 'hidden'
    })
    expect(frostedShells).toHaveLength(2)
    expect(
        frostedShells.every(
            (node: any) =>
                StyleSheet.flatten(node.props.style)?.backgroundColor === 'rgba(34, 34, 34, 0.82)'
        )
    ).toBe(true)

    // Toggling TransparentChatInput to true reactively switches mounted ChatInput to transparent without stale MMKV state.
    await act(async () => {
        mockSetMMKV(AppSettings.TransparentChatInput, true)
    })
    const reactiveTransparentShells = frostedRenderer!.root
        .findAllByType('View')
        .filter((node: any) => {
            const flat = StyleSheet.flatten(node.props.style)
            return flat?.borderRadius === 24 && flat?.overflow === 'hidden'
        })
    expect(
        reactiveTransparentShells.every(
            (node: any) => StyleSheet.flatten(node.props.style)?.backgroundColor === 'transparent'
        )
    ).toBe(true)
    await act(async () => frostedRenderer!.unmount())

    // When TransparentChatInput is true (even if TransparentChatUI is false), pill and empty send button stay 100% transparent without collapsing.
    mockMMKVState.set(AppSettings.TransparentChatUI, false)
    mockMMKVState.set(AppSettings.TransparentChatInput, true)
    let inputRenderer: ReturnType<typeof create>
    await act(async () => {
        inputRenderer = create(<ChatInput />)
    })

    const outerComposer = inputRenderer!.root.findByProps({ disabled: true })
    const outerStyle = StyleSheet.flatten(outerComposer.props.style)
    expect(outerStyle.backgroundColor).toBe('transparent')
    expect(outerStyle.borderColor).toBe('transparent')
    expect(outerStyle.borderWidth).toBe(0)
    expect(outerStyle.elevation).toBe(0)
    expect(outerStyle.shadowOpacity).toBe(0)
    expect(outerStyle.boxShadow).toEqual([])

    const textInput = inputRenderer!.root.findByType(TextInput)
    expect(StyleSheet.flatten(textInput.props.style).backgroundColor).toBe('transparent')
    expect(StyleSheet.flatten(textInput.props.style).minWidth).toBe(0)
    expect(StyleSheet.flatten(textInput.props.style).flex).toBe(1)
    expect(textInput.props.placeholder).toBe('chat.input.message')
    expect(textInput.props.editable).toBe(true)

    const rowWrapper = inputRenderer!.root
        .findAllByType('View')
        .find((node: any) => StyleSheet.flatten(node.props.style)?.flexDirection === 'row')
    expect(StyleSheet.flatten(rowWrapper!.props.style).backgroundColor).toBe('transparent')

    const paperclipTrigger = inputRenderer!.root
        .findAllByType('ContextMenuTrigger')
        .find((node: any) => node.props.icon === 'paper-clip')!
    expect(StyleSheet.flatten(paperclipTrigger.props.iconStyle).backgroundColor).toBe('transparent')

    const optionsIcon = inputRenderer!.root.findByProps({ name: 'up' })
    expect(StyleSheet.flatten(optionsIcon.props.style).backgroundColor).toBe('transparent')

    // Send button is transparent when empty + transparentChatUI ON, yet remains tappable.
    const sendIcon = inputRenderer!.root.findByProps({ name: 'arrow-up' })
    let sendButton = sendIcon.parent
    while (sendButton && typeof sendButton.props.onPress !== 'function') {
        sendButton = sendButton.parent
    }
    expect(sendButton).toBeDefined()
    expect(sendButton!.props.disabled).toBe(false)
    expect(StyleSheet.flatten(sendButton!.props.style).backgroundColor).toBe('transparent')
    const transparentGlassShells = inputRenderer!.root.findAllByType('View').filter((node: any) => {
        const flat = StyleSheet.flatten(node.props.style)
        return flat?.borderRadius === 24 && flat?.overflow === 'hidden'
    })
    expect(transparentGlassShells).toHaveLength(2)
    expect(
        transparentGlassShells.every(
            (node: any) => StyleSheet.flatten(node.props.style)?.backgroundColor === 'transparent'
        )
    ).toBe(true)

    // Typing text switches Send button to active accent color and shows collapsed right-arrow button.
    await act(async () => {
        textInput.props.onChangeText('Hello')
        inputRenderer!.update(<ChatInput />)
    })
    const rightArrowButton = inputRenderer!.root.findByProps({ iconName: 'right' })
    expect(StyleSheet.flatten(rightArrowButton.props.viewStyle).backgroundColor).toBe('transparent')
    const activeSendIcon = inputRenderer!.root.findByProps({ name: 'arrow-up' })
    let activeSendButton = activeSendIcon.parent
    while (activeSendButton && typeof activeSendButton.props.onPress !== 'function') {
        activeSendButton = activeSendButton.parent
    }
    expect(StyleSheet.flatten(activeSendButton!.props.style).backgroundColor).toBe('#5566ff')

    // Generating state shows crisp square stop icon on error accent fill.
    mockIsGenerating = true
    await act(async () => {
        inputRenderer!.update(<ChatInput />)
    })
    const stopIcon = inputRenderer!.root.findByProps({ name: 'square' })
    let stopButton = stopIcon.parent
    while (stopButton && typeof stopButton.props.onPress !== 'function') {
        stopButton = stopButton.parent
    }
    expect(StyleSheet.flatten(stopButton!.props.style).backgroundColor).toBe('#dd3333')
    mockIsGenerating = false

    // Disabled (no active provider) dims send button and disables it.
    mockActiveProviderAvailable = false
    mockComposerText = ''
    await act(async () => {
        inputRenderer!.update(<ChatInput />)
    })
    const disabledIcon = inputRenderer!.root.findByProps({ name: 'arrow-up' })
    let disabledSendButton = disabledIcon.parent
    while (disabledSendButton && typeof disabledSendButton.props.onPress !== 'function') {
        disabledSendButton = disabledSendButton.parent
    }
    expect(disabledSendButton!.props.disabled).toBe(true)
    expect(StyleSheet.flatten(disabledSendButton!.props.style).opacity).toBe(0.6)

    // Direct ChatInputOptions and ChatAppearancePreview checks.
    let optionsRenderer: ReturnType<typeof create>
    let previewRenderer: ReturnType<typeof create>
    await act(async () => {
        optionsRenderer = create(<ChatInputOptions disabled={false} />)
        previewRenderer = create(<ChatAppearancePreview />)
    })
    expect(
        StyleSheet.flatten(optionsRenderer!.root.findByProps({ name: 'up' }).props.style)
            .backgroundColor
    ).toBe('transparent')

    const previewPaperclip = previewRenderer!.root.findByProps({ name: 'paper-clip' })
    expect(StyleSheet.flatten(previewPaperclip.props.style).backgroundColor).toBe('transparent')
    const previewInputText = previewRenderer!.root.findByProps({
        children: 'settings.appearance.previewInput',
    })
    expect(StyleSheet.flatten(previewInputText.parent!.props.style).backgroundColor).toBe(
        'transparent'
    )

    await act(async () => {
        inputRenderer!.unmount()
        optionsRenderer!.unmount()
        previewRenderer!.unmount()
    })
})

test.each([
    { bubbles: false, input: false, label: 'both OFF' },
    { bubbles: true, input: true, label: 'both ON' },
    { bubbles: true, input: false, label: 'bubbles ON / input OFF' },
    { bubbles: false, input: true, label: 'bubbles OFF / input ON' },
])(
    'ChatScreen, ChatBubble, ChatInput, and ChatAppearancePreview respect independent toggles: $label',
    async ({ bubbles, input }) => {
        mockMMKVState.set(AppSettings.TransparentChatUI, bubbles)
        mockMMKVState.set(AppSettings.TransparentChatInput, input)

        const userEntry = createEntry(true)
        const assistantEntry = createEntry(false)

        let screenRenderer: ReturnType<typeof create>
        let userBubbleRenderer: ReturnType<typeof create>
        let assistantBubbleRenderer: ReturnType<typeof create>
        let previewRenderer: ReturnType<typeof create>

        await act(async () => {
            screenRenderer = create(<ChatScreen />)
            userBubbleRenderer = create(
                <ChatBubble
                    index={0}
                    isGenerating={false}
                    isLastMessage={false}
                    isGreeting={false}
                    entry={userEntry}
                />
            )
            assistantBubbleRenderer = create(
                <ChatBubble
                    index={1}
                    isGenerating={false}
                    isLastMessage={false}
                    isGreeting={false}
                    entry={assistantEntry}
                />
            )
            previewRenderer = create(<ChatAppearancePreview />)
        })

        // 1) ChatBubble follows TransparentChatUI strictly.
        const getBubbleStyle = (renderer: ReturnType<typeof create>) =>
            StyleSheet.flatten(
                renderer.root
                    .findAllByProps({ collapsable: false })
                    .find((node: any) => typeof node.props.onPressIn === 'function')!.props.style
            )

        const userStyle = getBubbleStyle(userBubbleRenderer!)
        const assistantStyle = getBubbleStyle(assistantBubbleRenderer!)
        expect(userStyle.backgroundColor).toBe(bubbles ? 'transparent' : '#222244')
        expect(userStyle.borderWidth).toBe(bubbles ? 0 : 1)
        expect(assistantStyle.backgroundColor).toBe(bubbles ? 'transparent' : '#181818')
        expect(assistantStyle.borderWidth).toBe(bubbles ? 0 : 1)

        // 2) ChatInput composer pill & detached 48x48 send circle follow TransparentChatInput strictly.
        const composerShells = screenRenderer!.root.findAllByType('View').filter((node: any) => {
            const flat = StyleSheet.flatten(node.props.style)
            return flat?.borderRadius === 24 && flat?.overflow === 'hidden'
        })
        expect(composerShells).toHaveLength(2)
        for (const shell of composerShells) {
            const flat = StyleSheet.flatten(shell.props.style)
            if (input) {
                expect(flat.backgroundColor).toBe('transparent')
                expect(flat.borderWidth).toBe(0)
            } else {
                expect(flat.backgroundColor).toBe('rgba(34, 34, 34, 0.82)')
                expect(flat.borderWidth).toBe(1)
                expect(flat.borderColor).toBe('rgba(255, 255, 255, 0.14)')
                expect(flat.borderTopColor).toBe('rgba(255, 255, 255, 0.22)')
            }
        }

        // 3) ChatScreen FloatingBottomGradient follows TransparentChatInput strictly (suppressed when true, visible when false).
        const screenGradients = screenRenderer!.root.findAllByType('LinearGradient')
        const bottomFadeGradient = screenGradients.find(
            (node: any) =>
                Array.isArray(node.props.colors) &&
                node.props.colors.length === 3 &&
                node.props.colors[2] === 'rgba(17, 17, 17, 0.62)'
        )
        if (input) {
            expect(bottomFadeGradient).toBeUndefined()
        } else {
            expect(bottomFadeGradient).toBeDefined()
            expect(bottomFadeGradient!.props.colors).toEqual([
                'rgba(17, 17, 17, 0)',
                'rgba(17, 17, 17, 0.34)',
                'rgba(17, 17, 17, 0.62)',
            ])
        }

        // 4) ChatAppearancePreview reflects both toggles independently.
        const previewBubbleViews = previewRenderer!.root
            .findAllByType('View')
            .filter((node: any) => {
                const flat = StyleSheet.flatten(node.props.style)
                return flat?.minHeight === 40 && flat?.borderRadius === 8
            })
        expect(previewBubbleViews).toHaveLength(2)
        const previewUserFlat = StyleSheet.flatten(previewBubbleViews[0].props.style)
        const previewCharFlat = StyleSheet.flatten(previewBubbleViews[1].props.style)
        expect(previewUserFlat.backgroundColor).toBe(bubbles ? 'transparent' : '#222244')
        expect(previewCharFlat.backgroundColor).toBe(bubbles ? 'transparent' : '#181818')

        const previewComposerShells = previewRenderer!.root
            .findAllByType('View')
            .filter((node: any) => {
                const flat = StyleSheet.flatten(node.props.style)
                return flat?.borderRadius === 24 && flat?.overflow === 'hidden'
            })
        expect(previewComposerShells).toHaveLength(2)
        for (const shell of previewComposerShells) {
            const flat = StyleSheet.flatten(shell.props.style)
            if (input) {
                expect(flat.backgroundColor).toBe('transparent')
                expect(flat.borderWidth).toBe(0)
            } else {
                expect(flat.backgroundColor).toBe('rgba(34, 34, 34, 0.82)')
                expect(flat.borderWidth).toBe(1)
            }
        }

        const previewBottomGradient = previewRenderer!.root
            .findAllByType('LinearGradient')
            .find(
                (node: any) =>
                    Array.isArray(node.props.colors) &&
                    node.props.colors.length === 3 &&
                    node.props.colors[2] === 'rgba(17, 17, 17, 0.62)'
            )
        expect(Boolean(previewBottomGradient)).toBe(!input)

        await act(async () => {
            screenRenderer!.unmount()
            userBubbleRenderer!.unmount()
            assistantBubbleRenderer!.unmount()
            previewRenderer!.unmount()
        })
    }
)

test('withAlpha and GlassSurface color tokens fall back safely on varied color formats or low-separation themes', async () => {
    expect(withAlpha('rgb(38, 34, 46)', 0.82)).toBe('rgba(38, 34, 46, 0.82)')
    expect(withAlpha('rgba(38, 34, 46, 0.5)', 0)).toBe('rgba(38, 34, 46, 0)')
    expect(withAlpha('#fff8', 0.5)).toBe('rgba(255, 255, 255, 0.5)')
    expect(withAlpha(' #26222E ', 0.8)).toBe('rgba(38, 34, 46, 0.8)')
    expect(withAlpha('#1g2h3i', 0.8)).toBe('#1g2h3i')

    const flatDarkTokens = getGlassSurfaceTokens({
        mode: 'dark',
        neutral: { _100: '#101010', _200: '#101010', _300: '#282828' },
        text: {},
    })
    expect(flatDarkTokens.backgroundColor).toBe('rgba(40, 40, 40, 0.8)')
    expect(flatDarkTokens.borderColor).toBe('rgba(255, 255, 255, 0.16)')
    expect(flatDarkTokens.borderTopColor).toBe('rgba(255, 255, 255, 0.24)')

    const invalidColorGlass = getGlassSurfaceStyle(
        {
            mode: 'dark',
            neutral: { _100: 'not-a-color', _200: 'transparent' },
        },
        { alpha: 0.82, fillColor: 'transparent' }
    )
    expect(invalidColorGlass.backgroundColor).toBe('rgba(38, 34, 46, 0.82)')
    expect(invalidColorGlass.borderWidth).toBe(1)

    let glassRenderer: ReturnType<typeof create>
    await act(async () => {
        glassRenderer = create(
            <GlassSurface
                transparent={false}
                borderRadius={24}
                alpha={0.82}
                fillColor="transparent">
                {null}
            </GlassSurface>
        )
    })
    const innerShell = glassRenderer!.root.findAllByType('View').find((node: any) => {
        const flat = StyleSheet.flatten(node.props.style)
        return flat?.borderRadius === 24 && flat?.overflow === 'hidden'
    })!
    expect(StyleSheet.flatten(innerShell.props.style).backgroundColor).toBe(
        'rgba(34, 34, 34, 0.82)'
    )
    await act(async () => glassRenderer!.unmount())
})
