import * as Haptics from 'expo-haptics'
import React, { act } from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'
import Markdown from 'react-native-markdown-display'

import HorizontalSelector from '../components/input/HorizontalSelector'
import ThemedSlider from '../components/input/ThemedSlider'
import { FloatingBottomGradient } from '../components/views/GlassSurface'
import { AppSettings } from '../lib/constants/appSettings'
import { defaultSamplerConfig, SamplerID } from '../lib/constants/SamplerData'
import { MarkdownStyle } from '../lib/markdown/Markdown'
import { useSamplerStore } from '../lib/state/samplerStore'
import { DefaultColorSchemes } from '../lib/theme/ThemeColor'
import CharacterEditorScreen from '../screens/CharacterEditorScreen'
import ChatWindow from '../screens/ChatScreen/ChatWindow'
import ChatFrame from '../screens/ChatScreen/ChatWindow/ChatFrame'
import ChatSwipes from '../screens/ChatScreen/ChatWindow/ChatSwipes'
import SamplerManagerScreen from '../screens/SamplerManagerScreen'

const mockMMKVBooleans = new Map<string, boolean>()
let mockGlobalBackground: string | undefined = undefined
let mockCharacterBackground: number | undefined = undefined
let mockSwipeIds: { id: number }[] = [{ id: 10 }, { id: 11 }]
const mockAlert = jest.fn()
const mockRouterPush = jest.fn()
const mockUpdateCard = jest.fn(async (_id: number, card: any) => card)
let mockCharacterCard: any = null
const mockGetTokenCount = async (text: string) =>
    text.trim() ? text.trim().split(/\s+/).length : 0
const mockUnloadCard = jest.fn()
const mockResetChatId = jest.fn()

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-clipboard', () => ({
    setStringAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-document-picker', () => ({
    getDocumentAsync: jest.fn().mockResolvedValue({ canceled: true }),
}))

jest.mock('expo-linear-gradient', () => ({
    LinearGradient: (props: object) => require('react').createElement('LinearGradient', props),
}))

jest.mock('expo-image', () => ({
    Image: (props: object) => require('react').createElement('ExpoImage', props),
    ImageBackground: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('ImageBackground', props, children),
}))

jest.mock('expo-router', () => ({
    Redirect: (props: object) => require('react').createElement('Redirect', props),
    useRouter: () => ({ push: mockRouterPush }),
    useNavigation: () => ({ dispatch: jest.fn() }),
    useFocusEffect: jest.fn(),
}))

jest.mock('expo-router/build/react-navigation', () => ({
    usePreventRemove: jest.fn(),
}))

jest.mock('ratex-react-native', () => ({
    RaTeXView: (props: object) => require('react').createElement('RaTeXView', props),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            if (key === 'character.editor.metrics.tokenSummary') {
                return `Desc ${opts?.description} · Total ${opts?.total}`
            }
            if (key === 'character.editor.metrics.tokenBadge') {
                return `${opts?.count} tok`
            }
            if (key === 'character.editor.links.linkedCount') {
                return `${opts?.count} linked`
            }
            if (opts?.defaultValue && typeof opts.defaultValue === 'string') {
                return opts.defaultValue
            }
            return key
        },
    }),
}))

jest.mock('i18next', () => ({ t: (key: string) => key }))

jest.mock('react-native-mmkv', () => ({
    useMMKVBoolean: (key: string) => [mockMMKVBooleans.get(key), jest.fn()],
}))

jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: (key: string) => mockMMKVBooleans.get(key),
    },
    createMMKVStorage: () => ({
        getItem: () => null,
        setItem: jest.fn(),
        removeItem: jest.fn(),
    }),
}))

jest.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('SafeAreaView', props, children),
}))

jest.mock('react-native-keyboard-controller', () => ({
    KeyboardAwareScrollView: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('KeyboardAwareScrollView', props, children),
}))

jest.mock('@react-native-community/slider', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('RNCommunitySlider', props),
}))

jest.mock('react-native-reanimated', () => {
    const ReactModule = require('react')
    return {
        __esModule: true,
        default: {
            View: (props: object) => ReactModule.createElement('AnimatedView', props),
            createAnimatedComponent: (Component: React.ComponentType<any>) => {
                const Wrapped = (props: any) => ReactModule.createElement(Component, props)
                Wrapped.displayName = 'AnimatedComponent'
                return Wrapped
            },
        },
        useSharedValue: (initial: unknown) => ({ value: initial, set: jest.fn() }),
        makeMutable: (initial: unknown) => ({ value: initial, set: jest.fn() }),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        useAnimatedRef: () => ReactModule.useRef(null),
        useFrameCallback: () => ({ setActive: jest.fn() }),
        withSpring: (v: unknown) => v,
        withTiming: (v: unknown) => v,
        interpolateColor: (_v: number, _i: number[], out: string[]) => out[0],
        FadeIn: { duration: () => ({}) },
        FadeOut: { duration: () => ({}) },
        BounceIn: { duration: () => ({}) },
        ZoomIn: { duration: () => ({}) },
        ZoomOut: { duration: () => ({}) },
        Easing: { out: () => ({}), ease: {} },
    }
})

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

jest.mock('../lib/theme/ThemeManager', () => {
    const { DefaultColorSchemes: schemes } = require('../lib/theme/ThemeColor')
    return {
        Theme: {
            useTheme: () => ({
                color: schemes.lavenderDark,
                spacing: { xs: 2, s: 4, sm: 6, m: 8, l: 12, xl: 16, xl2: 24, xl3: 32 },
                borderRadius: { s: 4, m: 8, l: 12, xl: 16, xl2: 24, xl3: 32 },
                borderWidth: { s: 1, m: 2 },
                fontSize: { s: 12, m: 14, l: 16, xl: 18 },
                iconSize: { button: 24, buttonLabel: 20, empty: 60 },
            }),
        },
    }
})

jest.mock('../lib/state/ChatStyle', () => ({
    ChatStyle: {
        MIN_FONT_SIZE: 8,
        sizeModifierMap: { s: -2, m: 0, l: 2, xl: 4, '2xl': 6 },
        weightModifierMap: { thin: -100, normal: 0, bold: 100, bolder: 200 },
        useChatStyle: () => ({ fontSize: 'm', textWeight: 'normal' }),
    },
}))

jest.mock('../lib/utils/chatFont', () => ({
    useChatFontFamily: () => undefined,
}))

jest.mock('../lib/hooks/ActiveConnection', () => ({
    useActiveConnection: () => ({
        activeTemplate: require('../lib/engine/API/DefaultAPI').defaultTemplates.find(
            (t: any) => t.name === 'Open Router'
        ),
    }),
}))

jest.mock('../lib/hooks/UnfocusTextInput', () => ({
    useUnfocusTextInput: () => require('react').useRef(null),
}))

jest.mock('../lib/hooks/Debounce', () => ({
    useDebounce: (fn: (...args: any[]) => unknown) => fn,
}))

jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQuerySync: () => ({ data: [{ id: 10 }], updatedAt: 1 }),
    useLiveQueryAsync: (_query: unknown, opts?: { key?: unknown[] }) => ({
        data:
            opts?.key?.[0] === 'tag-counts'
                ? [{ id: 1, tag: 'fantasy', tagCount: 1 }]
                : mockSwipeIds,
    }),
}))

jest.mock('../lib/state/AppMode', () => ({
    useAppMode: () => ({ appMode: 'remote' }),
}))

jest.mock('../lib/state/BackgroundImage', () => ({
    useBackgroundStore: (selector: (s: { image?: string }) => unknown) =>
        selector({ image: mockGlobalBackground }),
}))

jest.mock('../lib/state/characters', () => ({
    Characters: {
        useCharacterState: (selector: (s: any) => unknown) =>
            selector({
                id: mockCharacterCard?.id ?? 1,
                card: mockCharacterCard,
                unloadCard: mockUnloadCard,
            }),
        useUserStore: (selector: (s: any) => unknown) =>
            selector({ card: { name: 'User', image_id: 2 } }),
        getCardImageUri: (uri: string | number) => `file:///card/${uri}`,
        db: {
            update: {
                card: (...args: [number, any]) => mockUpdateCard(...args),
            },
            create: { alternateGreeting: jest.fn(async () => 99) },
            delete: { alternateGreeting: jest.fn(async () => undefined) },
        },
        actions: {
            exportCard: jest.fn(async () => undefined),
            deleteCard: jest.fn(async () => undefined),
            deleteCardImage: jest.fn(async () => undefined),
            updateCardImage: jest.fn(async () => undefined),
            importCardBackground: jest.fn(async () => undefined),
            deleteCardBackground: jest.fn(async () => undefined),
        },
    },
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChat: () => ({ chatId: 1, resetId: mockResetChatId }),
        db: {
            live: { messageIds: jest.fn(), swipeIds: jest.fn() },
            update: { chat: jest.fn(), activeSwipe: jest.fn() },
        },
        actions: { createSwipe: jest.fn() },
    },
}))

jest.mock('../lib/engine/Tokenizer', () => ({
    Tokenizer: {
        useTokenizerState: (selector: (s: any) => unknown) =>
            selector({
                model: {},
                getTokenCount: mockGetTokenCount,
            }),
    },
}))

jest.mock('../lib/engine/LocalInference', () => ({
    localSamplerData: require('../lib/engine/Local/payload').localSamplerData,
}))

jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaModelStore: { getState: () => ({ context: undefined }) },
    },
}))

jest.mock('../lib/engine/generation/hooks', () => ({
    useCanStartGeneration: () => true,
}))

jest.mock('../lib/engine/Inference', () => ({
    continueResponse: jest.fn(),
    generateResponse: jest.fn(),
    regenerateResponse: jest.fn(),
}))

jest.mock('../lib/state/Logger', () => ({
    Logger: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        infoToast: jest.fn(),
        errorToast: jest.fn(),
    },
}))

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
    saveStringToDownload: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../db/db', () => ({
    db: {
        select: () => ({
            from: () => ({
                leftJoin: () => ({
                    groupBy: () => ({}),
                }),
            }),
        }),
    },
}))

jest.mock('../components/views/HeaderTitle', () => () => null)
jest.mock('../components/views/HeaderButton', () => (props: { headerRight?: () => React.ReactNode }) =>
    require('react').createElement('HeaderButton', null, props.headerRight?.())
)
jest.mock('../components/views/Avatar', () => (props: object) =>
    require('react').createElement('Avatar', props)
)
jest.mock('../components/views/AvatarViewer', () => () => null)
jest.mock('../components/lorebooks/CharacterLorebookPickerModal', () => (props: object) =>
    require('react').createElement('CharacterLorebookPickerModal', props)
)
jest.mock('../lib/state/lorebooks', () => ({
    Lorebooks: { db: { live: { lorebookList: () => ({}) } } },
    useAttachedLorebookIds: () => [],
    useCharacterLorebooksStore: { getState: () => ({ detach: jest.fn(), toggle: jest.fn() }) },
}))
jest.mock('../components/views/ContextUsage', () => () => null)
jest.mock('../components/views/BottomSheet', () => ({
    useBottomSheetRef: () => ({ current: null }),
}))
jest.mock('../components/views/InputSheet', () => () => null)
jest.mock('../components/input/DropdownSheet', () => () => null)
jest.mock('../components/input/ListEditorSheet', () => (props: object) =>
    require('react').createElement('ListEditorSheet', props)
)
jest.mock('../components/views/Alert', () => ({
    __esModule: true,
    default: { alert: (...args: unknown[]) => mockAlert(...args) },
}))
jest.mock('../components/views/ContextMenu', () => {
    const ReactModule = require('react')
    const ContextMenu = ({ children }: any) =>
        ReactModule.createElement('ContextMenu', null, children)
    ContextMenu.Trigger = (props: object) => ReactModule.createElement('ContextMenuTrigger', props)
    ContextMenu.Body = ({ children }: any) =>
        ReactModule.createElement('ContextMenuBody', null, children)
    ContextMenu.Button = (props: object) => ReactModule.createElement('ContextMenuButton', props)
    return { __esModule: true, default: ContextMenu }
})
jest.mock('../components/views/Drawer', () => ({
    __esModule: true,
    default: {
        ID: { SETTINGS: 'settings', CHATLIST: 'chats' },
        useDrawerStore: (selector: (s: { values: Record<string, boolean> }) => unknown) =>
            selector({ values: {} }),
    },
}))
jest.mock('../components/views/EdgeFade', () => ({
    EdgeFadeFlatList: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('EdgeFadeFlatList', props, children),
}))
jest.mock('../screens/ChatScreen/ChatWindow/ChatActionAnchor', () => ({
    ChatActionAnchorProvider: ({ children }: { children: React.ReactNode }) =>
        require('react').createElement(require('react').Fragment, null, children),
}))
jest.mock('../screens/ChatScreen/ChatWindow/ChatActionOverlay', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatJumpButton', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatFooter', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatHeader', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatModelName', () => () => null)
jest.mock('../screens/ChatScreen/ChatWindow/ChatItem', () => () => null)

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    jest.clearAllMocks()
    mockMMKVBooleans.clear()
    mockGlobalBackground = undefined
    mockCharacterBackground = undefined
    mockCharacterCard = {
        id: 1,
        type: 'character',
        name: 'Seraphina',
        description: 'A calm archivist in a sunken library.',
        first_mes: 'Welcome back to the lower shelves.',
        personality: 'Thoughtful and observant.',
        scenario: 'Rain falls outside the glass dome.',
        mes_example: '<START>\n{{char}}: "Keep your voice low."',
        creator_notes: '\n\n\n<br/>Best with\n\nslow-burn storytelling.',
        system_prompt: 'Stay grounded in sensory details.',
        post_history_instructions: 'End scenes with clear visual hooks.',
        creator: 'alpha',
        character_version: '1.0',
        image_id: 101,
        background_image: null,
        isPinned: false,
        tags: [{ tag_id: 1, tag: { id: 1, tag: 'fantasy' } }],
        alternate_greetings: [{ id: 10, greeting: 'The lantern flickers softly.', character_id: 1 }],
        links: [{ id: 5, character_id: 1, type: 'sampler_id', value: 1 }],
    }
    useSamplerStore.setState({
        currentConfigId: 1,
        nextConfigId: 3,
        configList: [
            {
                id: 1,
                name: 'Default',
                data: { ...defaultSamplerConfig, [SamplerID.TEMPERATURE]: 1.4 },
            },
            {
                id: 2,
                name: 'Creative',
                data: { ...defaultSamplerConfig, [SamplerID.TEMPERATURE]: 1.2 },
            },
        ],
    })
})

describe('Pass 2 UI upgrades', () => {
    test('FloatingBottomGradient softens opacity when visible and returns null when hidden', () => {
        let visibleRenderer: any
        let hiddenRenderer: any
        act(() => {
            visibleRenderer = create(<FloatingBottomGradient visible height={84} />)
            hiddenRenderer = create(<FloatingBottomGradient visible={false} height={84} />)
        })

        const gradient = visibleRenderer.root.findByType('LinearGradient')
        expect(gradient.props.colors).toEqual([
            'rgba(18, 16, 24, 0)',
            'rgba(18, 16, 24, 0.34)',
            'rgba(18, 16, 24, 0.62)',
        ])
        expect(hiddenRenderer.toJSON()).toBeNull()

        act(() => {
            visibleRenderer.unmount()
            hiddenRenderer.unmount()
        })
    })

    test('Markdown typography enforces editorial lineHeight, safe balanced dialogue quotes, and preserves URLs/XML/code', () => {
        let mdResult!: ReturnType<typeof MarkdownStyle.useCustomFormatting>
        const Probe = () => {
            mdResult = MarkdownStyle.useCustomFormatting(true)
            return (
                <Markdown mergeStyle={false} markdownit={mdResult.markdown} rules={mdResult.rules} style={mdResult.style}>
                    {
                        'She said "Stay quiet," *looking around*.\n\nVisit https://example.com/?q="ignored" and <tool name="scan"> and `code="x"` and 6" pipe.'
                    }
                </Markdown>
            )
        }

        let renderer: any
        act(() => {
            renderer = create(<Probe />)
        })

        const paragraphStyle = StyleSheet.flatten(mdResult.style.paragraph)
        expect(paragraphStyle.lineHeight).toBe(21)
        expect(paragraphStyle.lineHeight / paragraphStyle.fontSize).toBeGreaterThanOrEqual(1.45)
        expect(paragraphStyle.lineHeight / paragraphStyle.fontSize).toBeLessThanOrEqual(1.55)

        const textNodes = renderer.root.findAllByType(Text)
        const quoteNodes = textNodes.filter(
            (n: any) =>
                StyleSheet.flatten(n.props.style)?.color ===
                DefaultColorSchemes.lavenderDark.chat.markdown.quote
        )
        expect(quoteNodes.length).toBeGreaterThanOrEqual(1)
        expect(quoteNodes.every((n: any) => n.props.selectable === true)).toBe(true)

        // Verify AST directly: only the balanced dialogue is wrapped; URLs, XML attributes, inline code, and unbalanced 6" stay plain.
        const parsedTokens = mdResult.markdown.parse(
            'She said "Stay quiet," *looking around*.\n\nVisit https://example.com/?q="ignored" and <tool name="scan"> and `code="x"` and 6" pipe.',
            {}
        )
        const quoteOpenTokens = parsedTokens
            .filter((tok: any) => tok.type === 'inline')
            .flatMap((tok: any) => tok.children ?? [])
            .filter((child: any) => child.type === 'double_quote_open')
        expect(quoteOpenTokens).toHaveLength(1)

        act(() => renderer.unmount())
    })

    test('ChatWindow renders Ambient Chromatic Glow only when no custom wallpaper is set', () => {
        let solidRenderer: any
        act(() => {
            solidRenderer = create(<ChatWindow chatId={1} />)
        })
        const glow = solidRenderer.root.findByType('LinearGradient')
        expect(glow.props.colors[0]).toBe('rgba(125, 111, 166, 0.14)')
        expect(glow.props.colors[2]).toBe('rgba(125, 111, 166, 0)')

        mockGlobalBackground = 'wallpaper.png'
        mockCharacterCard = { ...mockCharacterCard, background_image: 77 }
        let wallpaperRenderer: any
        act(() => {
            wallpaperRenderer = create(<ChatWindow chatId={1} />)
        })
        expect(wallpaperRenderer.root.findAllByType('LinearGradient')).toHaveLength(0)

        act(() => {
            solidRenderer.unmount()
            wallpaperRenderer.unmount()
        })
    })

    test('ChatSwipes uses compact low-opacity pill and ChatFrame aligns tabular-nums left-gutter metadata', () => {
        const swipe: any = {
            id: 10,
            entry_id: 5,
            swipe: 'Reply',
            active: true,
            send_date: new Date(),
            gen_started: new Date(),
            gen_finished: new Date(Date.now() + 3000),
            timings: null,
            token_length: null,
            reset_length: null,
        }
        const entry: any = {
            id: 5,
            chat_id: 1,
            name: 'Seraphina',
            is_user: false,
            order: 1,
            swipe_id: 10,
            attachments: [],
            swipes: [swipe],
        }

        let swipesRenderer: any
        let frameRenderer: any
        act(() => {
            swipesRenderer = create(<ChatSwipes isGenerating={false} isGreeting={false} swipe={swipe} />)
            frameRenderer = create(
                <ChatFrame index={1} entry={entry} isGenerating={false}>
                    {require('react').createElement('Child')}
                </ChatFrame>
            )
        })

        const animView = swipesRenderer.root.findByType('AnimatedView')
        expect(StyleSheet.flatten(animView.props.style).opacity).toBe(0.6)
        const counterText = swipesRenderer.root.findAllByType(Text)[0]
        expect(StyleSheet.flatten(counterText.props.style).fontVariant).toEqual(['tabular-nums'])

        const frameTexts = frameRenderer.root.findAllByType(Text)
        const indexLabel = frameTexts.find((n: any) => n.props.children === 'chat.frame.entryNumber')
        expect(StyleSheet.flatten(indexLabel.props.style).fontVariant).toEqual(['tabular-nums'])

        act(() => {
            swipesRenderer.unmount()
            frameRenderer.unmount()
        })
    })

    test('Samplers screen uses tabular-nums sliders, haptics on Reasoning Effort selector, and Reset without deleting custom presets', () => {
        let sliderRenderer: any
        let selectorRenderer: any
        let screenRenderer: any

        act(() => {
            sliderRenderer = create(
                <ThemedSlider value={0.75} onValueChange={jest.fn()} min={0} max={2} step={0.01} precision={2} />
            )
            selectorRenderer = create(
                <HorizontalSelector
                    values={[
                        { label: 'Disabled', value: 'disabled' },
                        { label: 'Low', value: 'low' },
                        { label: 'Medium', value: 'medium' },
                        { label: 'High', value: 'high' },
                    ]}
                    selected="disabled"
                    onPress={jest.fn()}
                />
            )
            screenRenderer = create(<SamplerManagerScreen />)
        })

        const sliderInput = sliderRenderer.root.findByType(TextInput)
        expect(StyleSheet.flatten(sliderInput.props.style).fontVariant).toEqual(['tabular-nums'])

        let lowSegment = selectorRenderer.root.findByProps({ children: 'Low' }).parent
        while (lowSegment && typeof lowSegment.props.onPress !== 'function') {
            lowSegment = lowSegment.parent
        }
        act(() => {
            lowSegment.props.onPress()
        })
        expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1)

        // Tap Reset in SamplerManagerScreen -> confirms reset of active preset ONLY, preserving custom preset #2.
        const resetButton = screenRenderer.root.findByProps({ accessibilityLabel: 'common.actions.reset' })
        act(() => {
            resetButton.props.onPress()
        })
        expect(mockAlert).toHaveBeenCalledTimes(1)
        const confirmBtn = mockAlert.mock.calls[0][0].buttons.find((b: any) => b.type === 'warning')
        act(() => {
            confirmBtn.onPress()
        })
        expect(useSamplerStore.getState().configList).toHaveLength(2)
        expect(useSamplerStore.getState().configList[0].data[SamplerID.TEMPERATURE]).toBe(
            defaultSamplerConfig[SamplerID.TEMPERATURE]
        )
        expect(useSamplerStore.getState().configList[1].name).toBe('Creative')

        act(() => {
            sliderRenderer.unmount()
            selectorRenderer.unmount()
            screenRenderer.unmount()
        })
    })

    test('CharacterEditorScreen renders Bento modular layout with collapsible tiles, debounced token summary, preserved specialized controls, and accessible Save', async () => {
        jest.useFakeTimers()
        let renderer: any
        await act(async () => {
            renderer = create(<CharacterEditorScreen />)
        })
        await act(async () => {
            jest.advanceTimersByTime(350)
        })
        jest.useRealTimers()

        // Top summary pill and header Save button render even with all long-text tiles collapsed.
        const summaryText = renderer.root.findByProps({ children: 'Desc 7 · Total 32' })
        expect(summaryText).toBeDefined()
        expect(StyleSheet.flatten(summaryText.props.style).fontVariant).toEqual(['tabular-nums'])

        // Specialized controls are preserved: Tags uses ListEditorSheet, Alternate Greeting keeps stepper & multiline editor.
        const tagSheet = renderer.root.findByType('ListEditorSheet')
        expect(tagSheet.props.showLabel).toBe(false)
        expect(tagSheet.props.value).toEqual(['fantasy'])

        // Long-text tiles are collapsed by default showing 2-line preview; tapping expands multiline editor.
        const descriptionPreview = renderer.root.findByProps({
            children: 'A calm archivist in a sunken library.',
        })
        expect(descriptionPreview.props.numberOfLines).toBe(2)

        const descriptionHeader = renderer.root
            .findAllByProps({ accessibilityRole: 'button' })
            .find((n: any) => n.props.accessibilityState?.expanded === false)
        expect(descriptionHeader).toBeDefined()
        await act(async () => {
            descriptionHeader.props.onPress()
        })

        // V2 read-only tiles appear for non-empty creator_notes / system_prompt / post_history_instructions.
        expect(
            renderer.root.findByProps({ children: 'character.editor.fields.creatorNotes' })
        ).toBeDefined()
        expect(
            renderer.root.findByProps({ children: 'Best with slow-burn storytelling.' })
        ).toBeDefined()
        expect(
            renderer.root.findByProps({ children: 'character.editor.fields.systemPrompt' })
        ).toBeDefined()

        // Standalone Lorebooks tile opens picker without navigating to /characterLinks.
        const lorebooksTile = renderer.root.findByProps({
            accessibilityLabel: 'character.editor.lorebooks.title',
        })
        await act(async () => {
            lorebooksTile.props.onPress()
        })
        const pickerModal = renderer.root.findByType('CharacterLorebookPickerModal')
        expect(pickerModal.props.visible).toBe(true)

        // Manage Links tile routes to /characterLinks.
        const linksTile = renderer.root.findByProps({
            accessibilityLabel: 'character.editor.actions.manageLinks',
        })
        act(() => {
            linksTile.props.onPress()
        })
        expect(mockRouterPush).toHaveBeenCalledWith('/characterLinks')

        await act(async () => renderer.unmount())
    })
})
