import fs from 'fs'
import path from 'path'
import React, { act } from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'

import ChatAppearancePreview from '../components/settings/ChatAppearancePreview'
import { exportPreferences } from '../lib/backup/policy'
import { readPreferences } from '../lib/backup/preferences'
import { AppSettings, AppSettingsDefault } from '../lib/constants/appSettings'
import { MarkdownStyle } from '../lib/markdown/Markdown'
import type { ChatMessage } from '../lib/state/chat/types'
import AppearanceSettings from '../screens/AppSettingsScreen/AppearanceSettings'
import ChatInput from '../screens/ChatScreen/ChatInput'
import ChatInputOptions from '../screens/ChatScreen/ChatInput/ChatInputOptions'
import ChatBubble from '../screens/ChatScreen/ChatWindow/ChatBubble'
import ChatFrame from '../screens/ChatScreen/ChatWindow/ChatFrame'
import ChatReasoning from '../screens/ChatScreen/ChatWindow/ChatReasoning'
import ChatText from '../screens/ChatScreen/ChatWindow/ChatText'

const mockMMKVState = new Map<string, boolean>()
const mockSetMMKV = jest.fn((key: string, value: boolean) => {
    mockMMKVState.set(key, value)
})
let mockComposerText = ''
let mockActiveProviderAvailable = true
let mockIsGenerating = false

jest.mock('react-native-mmkv', () => ({
    useMMKVBoolean: (key: string) => [
        mockMMKVState.get(key),
        (next: boolean) => mockSetMMKV(key, next),
    ],
}))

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
        FadeInDown: { duration: jest.fn(() => ({ springify: jest.fn(() => ({ damping: jest.fn(() => ({ stiffness: jest.fn() })) })) })) },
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
                card?: { name?: string; image_id?: number; background_image?: string }
            }) => unknown
        ) => selector({ card: { name: 'Char', image_id: 1 } }),
        useUserStore: (selector: (s: { card?: { name?: string; image_id?: number } }) => unknown) =>
            selector({ card: { name: 'User', image_id: 2 } }),
        getCardImageUri: (id: number | string) => `file:///card/${id}.png`,
    },
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChat: () => ({ chatId: 1 }),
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
}))

jest.mock('../screens/ChatScreen/AuthorNote', () => ({
    useAuthorNoteState: () => ({ ref: { current: null } }),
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
        useDrawerStore: (selector: (s: { setShow: () => void }) => unknown) =>
            selector({ setShow: jest.fn() }),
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
    mockSetMMKV.mockClear()
    mockComposerText = ''
    mockActiveProviderAvailable = true
    mockIsGenerating = false
})

test('TransparentChatUI defaults to false, uses settings-* prefix, and exports in preferences', () => {
    expect(AppSettings.TransparentChatUI).toBe('settings-transparent-chat-ui')
    expect(AppSettingsDefault[AppSettings.TransparentChatUI]).toBe(false)

    const values = new Map<string, string | boolean>([[AppSettings.TransparentChatUI, true]])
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
    expect(exportPreferences(prefs, false)[AppSettings.TransparentChatUI]).toBe(true)
})

test('all locale files include settings.appearance.transparentChatUI keys', () => {
    const localesDir = path.join(__dirname, '../i18n/locales')
    for (const locale of ['en', 'id', 'ru', 'zh']) {
        const settingsJson = JSON.parse(
            fs.readFileSync(path.join(localesDir, locale, 'settings.json'), 'utf8')
        )
        expect(typeof settingsJson['settings.appearance.transparentChatUI']).toBe('string')
        expect(settingsJson['settings.appearance.transparentChatUI'].length).toBeGreaterThan(0)
        expect(typeof settingsJson['settings.appearance.transparentChatUIDescription']).toBe(
            'string'
        )
        expect(
            settingsJson['settings.appearance.transparentChatUIDescription'].length
        ).toBeGreaterThan(0)
    }

    const enSettings = JSON.parse(
        fs.readFileSync(path.join(localesDir, 'en', 'settings.json'), 'utf8')
    )
    expect(enSettings['settings.appearance.transparentChatUI']).toBe(
        'Transparent Chat Bubbles & Input'
    )
    expect(enSettings['settings.appearance.transparentChatUIDescription']).toBe(
        'Make message bubble backgrounds and the bottom message input bar 100% transparent so the chat background shows through.'
    )
})

test('AppearanceSettings renders Transparent Chat Bubbles & Input toggle and updates MMKV state', async () => {
    mockMMKVState.set(AppSettings.TransparentChatUI, false)
    let renderer: ReturnType<typeof create>
    await act(async () => {
        renderer = create(<AppearanceSettings />)
    })

    const switches = renderer!.root.findAllByType('ThemedSwitchRow')
    const transparentSwitch = switches.find(
        (node: any) => node.props.label === 'settings.appearance.transparentChatUI'
    )
    expect(transparentSwitch).toBeDefined()
    expect(transparentSwitch!.props.description).toBe(
        'settings.appearance.transparentChatUIDescription'
    )
    expect(transparentSwitch!.props.value).toBe(false)

    await act(async () => {
        transparentSwitch!.props.onChangeValue(true)
    })
    expect(mockSetMMKV).toHaveBeenCalledWith(AppSettings.TransparentChatUI, true)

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

test('ChatInput, ChatInputOptions, and ChatAppearancePreview become transparent when TransparentChatUI is true and style empty vs filled send button', async () => {
    // When TransparentChatUI is false, pill renders frosted glass with non-collapsing flex and frosted empty send button.
    mockMMKVState.set(AppSettings.TransparentChatUI, false)
    let frostedRenderer: ReturnType<typeof create>
    await act(async () => {
        frostedRenderer = create(<ChatInput />)
    })
    const frostedInput = frostedRenderer!.root.findByType(TextInput)
    expect(StyleSheet.flatten(frostedInput.props.style)).toMatchObject({
        flex: 1,
        minWidth: 0,
    })
    const frostedPillView = frostedRenderer!.root
        .findAllByType('View')
        .find((node: any) => {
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
    await act(async () => frostedRenderer!.unmount())

    // When TransparentChatUI is true, pill and empty send button stay 100% transparent without collapsing.
    mockMMKVState.set(AppSettings.TransparentChatUI, true)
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
    const transparentGlassShells = inputRenderer!.root
        .findAllByType('View')
        .filter((node: any) => {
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
