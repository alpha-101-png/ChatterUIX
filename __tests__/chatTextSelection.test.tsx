import React, { act } from 'react'
import { Text } from 'react-native'
import Markdown from 'react-native-markdown-display'

import { MarkdownStyle } from '../lib/markdown/Markdown'
import type { ChatMessage } from '../lib/state/chat/types'
import { useChatActionsState } from '../lib/state/components/ChatControls'
import ChatWindow from '../screens/ChatScreen/ChatWindow'
import ChatBubble from '../screens/ChatScreen/ChatWindow/ChatBubble'
import ChatReasoning from '../screens/ChatScreen/ChatWindow/ChatReasoning'
import ChatText from '../screens/ChatScreen/ChatWindow/ChatText'
import ChatTextLast from '../screens/ChatScreen/ChatWindow/ChatTextLast'

jest.mock('expo-clipboard', () => ({
    setStringAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-image', () => ({
    Image: (props: object) => require('react').createElement('ExpoImage', props),
    ImageBackground: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('ExpoImageBackground', props, children),
}))

jest.mock('ratex-react-native', () => ({
    RaTeXView: (props: object) => require('react').createElement('RaTeXView', props),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}))

jest.mock('react-native-mmkv', () => ({
    useMMKVBoolean: () => [false, jest.fn()],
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
        useAnimatedRef: () => ReactModule.useRef(null),
        useSharedValue: (value: unknown) => ({ value, set: jest.fn() }),
        useFrameCallback: () => ({ setActive: jest.fn() }),
        useAnimatedStyle: () => ({}),
        useAnimatedReaction: jest.fn(),
        FadeIn: { duration: jest.fn() },
        FadeOut: { duration: jest.fn() },
    }
})

jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: {
                shadow: { color: '#000000', opacity: 0.25 },
                primary: { _500: '#5566ff', _800: '#3344cc' },
                neutral: { _100: '#111111', _300: '#333333' },
                text: { _100: '#ffffff', _200: '#eeeeee' },
                chat: {
                    text: '#ffffff',
                    metadata: '#aaaaaa',
                    user: { background: '#222222', border: '#444444' },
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
            },
            spacing: { s: 4, sm: 6, m: 8, l: 12 },
            borderRadius: { m: 8 },
            fontSize: { s: 12 },
        }),
    },
}))

jest.mock('../lib/state/ChatStyle', () => ({
    ChatStyle: {
        MIN_FONT_SIZE: 8,
        sizeModifierMap: { s: -2, m: 0, l: 2, xl: 4, '2xl': 6 },
        weightModifierMap: { thin: -100, normal: 0, bold: 100, bolder: 200 },
        useChatStyle: () => ({ fontSize: 'm', textWeight: 'normal' }),
    },
}))

jest.mock('../lib/hooks/TextFilter', () => ({
    useTextFilter: (value: string) => ({ result: value, found: false }),
}))

jest.mock('../lib/state/AppMode', () => ({
    useAppMode: () => ({ appMode: 'remote' }),
}))

jest.mock('../lib/state/BackgroundImage', () => ({
    useBackgroundStore: (selector: (s: { image?: string }) => unknown) => selector({}),
}))

jest.mock('../lib/state/characters', () => ({
    Characters: {
        useCharacterState: (selector: (s: { card?: { background_image?: string } }) => unknown) =>
            selector({}),
        getCardImageUri: (uri: string) => uri,
    },
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        db: {
            live: { messageIds: jest.fn() },
            update: { chat: jest.fn() },
        },
    },
}))

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
}))

jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQuerySync: () => ({ data: [{ id: 10 }], updatedAt: 1 }),
}))

jest.mock('../lib/hooks/Debounce', () => ({
    useDebounce: (fn: (...args: any[]) => unknown) => fn,
}))

jest.mock('../lib/engine/generation/hooks', () => ({
    useSwipeGeneration: () => undefined,
}))

jest.mock('../lib/engine/generation/lifecycle', () => ({
    finishGeneration: jest.fn(),
}))

jest.mock('../lib/state/Logger', () => ({
    Logger: {
        infoToast: jest.fn(),
        errorToast: jest.fn(),
        stackTrace: jest.fn(),
    },
}))

jest.mock('@react-native-vector-icons/octicons/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('Octicon', props),
}))

jest.mock('../components/buttons/IconButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('IconButton', props),
}))

jest.mock('../components/buttons/ThemedButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('ThemedButton', props),
}))

jest.mock('../components/text/AnimatedEllipsis', () => ({
    __esModule: true,
    default: () => require('react').createElement('AnimatedEllipsis'),
}))

jest.mock('../components/views/HeaderTitle', () => ({
    __esModule: true,
    default: () => require('react').createElement('HeaderTitle'),
}))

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
    useMessageActionAnchor: () => require('react').useRef(null),
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatActionOverlay', () => ({
    __esModule: true,
    default: () => require('react').createElement('ChatActionOverlay'),
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatAttachments', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatSwipes', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatJumpButton', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatFooter', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatHeader', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatItem', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatModelName', () => ({
    __esModule: true,
    default: () => null,
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const createEntry = (text = 'Hello **world** and "quoted" `code`'): ChatMessage => ({
    id: 42,
    chat_id: 1,
    name: 'Assistant',
    is_user: false,
    order: 0,
    swipe_id: 100,
    attachments: [],
    swipes: [
        {
            id: 100,
            entry_id: 42,
            swipe: text,
            active: true,
            send_date: new Date(2025, 0, 1),
            gen_started: new Date(2025, 0, 1),
            gen_finished: new Date(2025, 0, 1),
            timings: null,
            token_length: null,
            reset_length: null,
            reasoning: {
                swipe_id: 100,
                reset_length: null,
                content: 'Thought *process*',
            },
        },
    ],
})

beforeEach(() => {
    useChatActionsState.getState().dismiss()
    jest.restoreAllMocks()
})

test('ChatBubble removes onLongPress edit mode while single-tap still toggles floating actions', async () => {
    const entry = createEntry()
    let renderer: ReturnType<typeof create>
    await act(async () => {
        renderer = create(
            <ChatBubble
                index={0}
                isGenerating={false}
                isLastMessage={false}
                isGreeting={false}
                entry={entry}
            />
        )
    })

    const pressable = renderer!.root.findByProps({ collapsable: false })
    expect(pressable.props.onLongPress).toBeUndefined()

    let now = 1000
    jest.spyOn(Date, 'now').mockImplementation(() => now)

    // Quick single tap opens and closes the floating action bar.
    await act(async () => {
        pressable.props.onPressIn({ nativeEvent: { pageX: 20, pageY: 20 } })
        now += 80
        pressable.props.onPress({ nativeEvent: { pageX: 22, pageY: 21 } })
    })
    expect(useChatActionsState.getState().activeEntryId).toBe(42)

    await act(async () => {
        pressable.props.onPressIn({ nativeEvent: { pageX: 20, pageY: 20 } })
        now += 80
        pressable.props.onPress({ nativeEvent: { pageX: 20, pageY: 20 } })
    })
    expect(useChatActionsState.getState().activeEntryId).toBeUndefined()

    // Releasing after a long-press or drag selection must not toggle the floating toolbar.
    await act(async () => {
        pressable.props.onPressIn({ nativeEvent: { pageX: 20, pageY: 20 } })
        now += 500
        pressable.props.onPress({ nativeEvent: { pageX: 20, pageY: 20 } })
    })
    expect(useChatActionsState.getState().activeEntryId).toBeUndefined()

    await act(async () => {
        pressable.props.onPressIn({ nativeEvent: { pageX: 20, pageY: 20 } })
        now += 100
        pressable.props.onPress({ nativeEvent: { pageX: 50, pageY: 20 } })
    })
    expect(useChatActionsState.getState().activeEntryId).toBeUndefined()

    await act(async () => renderer!.unmount())
})

test('ChatText, ChatTextLast, ChatReasoning, and Markdown render selectable text nodes in view mode', async () => {
    const entry = createEntry(
        'Plain text\n\nBold **word** *italics* ~~old~~ "quote" `inline` [link](https://example.com)\n\n```ts\nconst a = 1\n```\n\n    const b = 2'
    )

    let textRenderer: ReturnType<typeof create>
    await act(async () => {
        textRenderer = create(
            <ChatText
                swipeText={entry.swipes[0].swipe}
                reasoning={entry.swipes[0].reasoning?.content}
            />
        )
    })

    const textNodes = textRenderer!.root.findAllByType(Text)
    expect(textNodes.length).toBeGreaterThan(0)
    const selectableTexts = textNodes.filter((node: any) => node.props.selectable === true)
    expect(selectableTexts.length).toBeGreaterThan(0)
    for (const expected of [
        'Plain text',
        'word',
        'italics',
        'old',
        'quote',
        'inline',
        'link',
        'const a = 1',
        'const b = 2',
    ]) {
        expect(
            selectableTexts.some(
                (node: any) =>
                    typeof node.props.children === 'string' &&
                    node.props.children.includes(expected)
            )
        ).toBe(true)
    }
    // Every Markdown content node (other than the fence header and reasoning toggle labels) should be selectable.
    expect(
        textNodes
            .filter(
                (node: any) =>
                    node.props.children !== 'ts' &&
                    node.props.children !== 'chat.reasoning.label' &&
                    node.props.selectable !== true
            )
            .map((node: any) => ({
                children: node.props.children,
                selectable: node.props.selectable,
            }))
    ).toEqual([])

    let lastRenderer: ReturnType<typeof create>
    await act(async () => {
        lastRenderer = create(<ChatTextLast isGenerating={false} swipe={entry.swipes[0]} />)
    })
    const lastTextNodes = lastRenderer!.root.findAllByType(Text)
    expect(lastTextNodes.some((node: any) => node.props.selectable === true)).toBe(true)

    const ReasoningProbe = () => {
        const { markdown, rules, style } = MarkdownStyle.useCustomFormatting(false)
        return (
            <Markdown mergeStyle={false} markdownit={markdown} rules={rules} style={style}>
                {'Editable fallback'}
            </Markdown>
        )
    }
    let nonSelectableRenderer: ReturnType<typeof create>
    await act(async () => {
        nonSelectableRenderer = create(<ReasoningProbe />)
    })
    expect(
        nonSelectableRenderer!.root
            .findAllByType(Text)
            .every((node: any) => node.props.selectable !== true)
    ).toBe(true)

    let reasoningRenderer: ReturnType<typeof create>
    await act(async () => {
        reasoningRenderer = create(<ChatReasoning content="Reasoning line" />)
    })
    // Open the reasoning accordion and verify rendered Markdown text is selectable.
    const accordionHeader = reasoningRenderer!.root.find(
        (node: any) => typeof node.props?.onPress === 'function'
    )
    await act(async () => {
        accordionHeader.props.onPress()
    })
    expect(
        reasoningRenderer!.root
            .findAllByType(Text)
            .some((node: any) => node.props.selectable === true)
    ).toBe(true)

    await act(async () => {
        textRenderer!.unmount()
        lastRenderer!.unmount()
        nonSelectableRenderer!.unmount()
        reasoningRenderer!.unmount()
    })
})

test('ChatWindow disables removeClippedSubviews so Android text-selection handles are preserved', async () => {
    let renderer: ReturnType<typeof create>
    await act(async () => {
        renderer = create(<ChatWindow chatId={1} />)
    })

    const list = renderer!.root.findByType('EdgeFadeFlatList')
    expect(list.props.removeClippedSubviews).toBe(false)
    expect(list.props.keyboardShouldPersistTaps).toBe('handled')

    await act(async () => renderer!.unmount())
})
