import * as Haptics from 'expo-haptics'
import React, { act } from 'react'
import { StyleSheet } from 'react-native'
import { withSpring } from 'react-native-reanimated'

import ListButton from '../components/buttons/ListButton'
import ThemedSwitchRow from '../components/input/ThemedSwitchRow'
import { useSpringPress } from '../lib/animations/useSpringPress'
import { AppSettings, AppSettingsDefault } from '../lib/constants/appSettings'
import { useChatActionsState } from '../lib/state/components/ChatControls'
import {
    isHapticFeedbackEnabled,
    triggerLightImpactHaptic,
    triggerSelectionHaptic,
} from '../lib/utils/haptics'
import ChatWindow from '../screens/ChatScreen/ChatWindow'
import ChatBubble from '../screens/ChatScreen/ChatWindow/ChatBubble'
import ChatSwipes from '../screens/ChatScreen/ChatWindow/ChatSwipes'

const mockMMKVBooleans = new Map<string, boolean>()
let mockEntryIds: { id: number }[] = [{ id: 2 }, { id: 1 }]
let mockSwipeIds: { id: number }[] = [{ id: 10 }, { id: 11 }]
const mockActiveSwipeUpdate = jest.fn()
const mockChatItemRenderCalls: { entryId: number; animateEntrance?: boolean }[] = []
const mockSharedScaleSet = jest.fn()

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))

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

jest.mock('expo-router', () => ({
    useRouter: () => ({ push: jest.fn() }),
    useFocusEffect: jest.fn(),
}))

jest.mock('expo-image', () => ({
    ImageBackground: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('ImageBackground', props, children),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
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
        useSharedValue: (initial: number) => ({ value: initial, set: mockSharedScaleSet }),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        withSpring: jest.fn((value: number) => value),
        withTiming: jest.fn((value: number) => value),
        interpolateColor: jest.fn(
            (_value: number, _input: number[], output: string[]) => output[0]
        ),
        makeMutable: (initial: unknown) => ({ value: initial, set: jest.fn() }),
        useAnimatedRef: () => ReactModule.useRef(null),
        useFrameCallback: () => ({ setActive: jest.fn() }),
    }
})

jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: {
                shadow: { color: '#000000', opacity: 0.2 },
                primary: { _300: '#4455aa', _500: '#5566ff' },
                neutral: {
                    _100: '#111111',
                    _200: '#222222',
                    _300: '#333333',
                    _400: '#444444',
                    _500: '#555555',
                },
                text: { _100: '#ffffff', _200: '#eeeeee', _400: '#aaaaaa' },
                error: { _300: '#ff6666', _500: '#cc3333' },
                chat: {
                    text: '#ffffff',
                    metadata: '#aaaaaa',
                    user: { background: '#222244', border: '#444466' },
                    character: { background: '#181818', border: '#383838' },
                },
            },
            spacing: { s: 4, sm: 6, m: 8, l: 12, xl: 16 },
            borderRadius: { m: 8 },
            borderWidth: { s: 1 },
            fontSize: { s: 12, l: 16 },
        }),
    },
}))

jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQuerySync: () => ({ data: mockEntryIds, updatedAt: 1 }),
    useLiveQueryAsync: () => ({ data: mockSwipeIds }),
}))

jest.mock('../lib/hooks/Debounce', () => ({
    useDebounce: (fn: (...args: any[]) => unknown) => fn,
}))

jest.mock('../lib/hooks/useChatBubbleStyle', () => ({
    useChatBubbleStyle: () => ({ backgroundColor: '#181818', borderWidth: 1 }),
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
        useChat: () => ({ chatId: 1 }),
        db: {
            live: { messageIds: jest.fn(), swipeIds: jest.fn() },
            update: {
                chat: jest.fn(),
                activeSwipe: (...args: unknown[]) => mockActiveSwipeUpdate(...args),
            },
        },
        actions: { createSwipe: jest.fn() },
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

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
}))

jest.mock('../lib/components/AnimatedComponents', () => ({
    AnimatedPressable: (props: object) =>
        require('react').createElement('AnimatedPressable', props),
}))

jest.mock('../components/text/TText', () => ({
    __esModule: true,
    default: ({ children, ...props }: { children?: React.ReactNode }) =>
        require('react').createElement('TText', props, children),
}))

jest.mock('../components/buttons/IconButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('IconButton', props),
}))

jest.mock('../components/views/HeaderTitle', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/views/Drawer', () => ({
    __esModule: true,
    default: {
        ID: { SETTINGS: 'settings', CHATLIST: 'chats' },
        useDrawerStore: (selector: (s: { values: Record<string, boolean> }) => unknown) =>
            selector({ values: {} }),
    },
}))

jest.mock('../components/views/EdgeFade', () => {
    const ReactModule = require('react')
    return {
        EdgeFadeFlatList: ({ data, CellRendererComponent }: any) =>
            ReactModule.createElement(
                'EdgeFadeFlatList',
                null,
                data.map((item: any) =>
                    ReactModule.createElement(CellRendererComponent, {
                        key: item.entryId,
                        item,
                    })
                )
            ),
    }
})

jest.mock('../screens/ChatScreen/ChatWindow/ChatActionAnchor', () => ({
    ChatActionAnchorProvider: ({ children }: { children: React.ReactNode }) =>
        require('react').createElement(require('react').Fragment, null, children),
    useMessageActionAnchor: () => require('react').useRef(null),
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatActionOverlay', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatAttachments', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/RegenerateSheet', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatText', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatTextLast', () => ({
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

jest.mock('../screens/ChatScreen/ChatWindow/ChatModelName', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../screens/ChatScreen/ChatWindow/ChatItem', () => ({
    __esModule: true,
    default: (props: { entryId: number; animateEntrance?: boolean }) => {
        mockChatItemRenderCalls.push({
            entryId: props.entryId,
            animateEntrance: props.animateEntrance,
        })
        return require('react').createElement('ChatItem', props)
    },
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    jest.clearAllMocks()
    mockMMKVBooleans.clear()
    mockEntryIds = [{ id: 2 }, { id: 1 }]
    mockSwipeIds = [{ id: 10 }, { id: 11 }]
    mockChatItemRenderCalls.length = 0
    useChatActionsState.getState().dismiss()
})

describe('Haptics utility and interactions', () => {
    test('hapticFeedbackEnabled defaults to true and gates selection/impact haptics', () => {
        expect(AppSettingsDefault[AppSettings.HapticFeedbackEnabled]).toBe(true)
        expect(isHapticFeedbackEnabled()).toBe(true)

        triggerSelectionHaptic()
        triggerLightImpactHaptic()
        expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1)
        expect(Haptics.impactAsync).toHaveBeenCalledWith('light')

        mockMMKVBooleans.set(AppSettings.HapticFeedbackEnabled, false)
        expect(isHapticFeedbackEnabled()).toBe(false)
        triggerSelectionHaptic()
        triggerLightImpactHaptic()
        expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1)
        expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)
    })

    test('ChatSwipes triggers selection haptic when swiping left or right between existing variants', () => {
        const swipe: any = {
            id: 10,
            entry_id: 5,
            swipe: 'First',
            active: true,
            send_date: new Date(),
            gen_started: new Date(),
            gen_finished: new Date(),
            timings: null,
            token_length: null,
            reset_length: null,
        }

        let renderer: any
        act(() => {
            renderer = create(<ChatSwipes isGenerating={false} isGreeting={false} swipe={swipe} />)
        })

        const rightButton = renderer.root
            .findAllByType('IconButton')
            .find((b: any) => b.props.iconName === 'right')
        act(() => {
            rightButton.props.onPress()
        })
        expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1)
        expect(mockActiveSwipeUpdate).toHaveBeenCalledWith(11)

        act(() => {
            renderer.update(
                <ChatSwipes isGenerating={false} isGreeting={false} swipe={{ ...swipe, id: 11 }} />
            )
        })
        const leftButton = renderer.root
            .findAllByType('IconButton')
            .find((b: any) => b.props.iconName === 'left')
        act(() => {
            leftButton.props.onPress()
        })
        expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2)
        expect(mockActiveSwipeUpdate).toHaveBeenCalledWith(10)

        act(() => renderer.unmount())
    })

    test('ChatBubble fires haptic on tap to open toolbar but not on long-press drag suppression', () => {
        const entry: any = {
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
                    swipe: 'Hello',
                    active: true,
                    send_date: new Date(),
                    gen_started: new Date(),
                    gen_finished: new Date(),
                    timings: null,
                    token_length: null,
                    reset_length: null,
                },
            ],
        }

        let renderer: any
        act(() => {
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
        const pressable = renderer.root.findByProps({ collapsable: false })

        let now = 1000
        const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now)

        act(() => {
            pressable.props.onPressIn({ nativeEvent: { pageX: 10, pageY: 10 } })
            now += 500
            pressable.props.onPress({ nativeEvent: { pageX: 10, pageY: 10 } })
        })
        expect(Haptics.impactAsync).not.toHaveBeenCalled()

        act(() => {
            pressable.props.onPressIn({ nativeEvent: { pageX: 10, pageY: 10 } })
            now += 60
            pressable.props.onPress({ nativeEvent: { pageX: 11, pageY: 10 } })
        })
        expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)

        nowSpy.mockRestore()
        act(() => renderer.unmount())
    })

    test('ThemedSwitchRow triggers selection haptic when toggled', () => {
        const onChangeValue = jest.fn()
        let renderer: any
        act(() => {
            renderer = create(
                <ThemedSwitchRow label="Haptic" value={true} onChangeValue={onChangeValue} />
            )
        })

        const switchEl = renderer.root.findByProps({ accessibilityLabel: 'Haptic' })
        act(() => {
            switchEl.props.onValueChange(false)
        })
        expect(onChangeValue).toHaveBeenCalledWith(false)
        expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1)

        act(() => renderer.unmount())
    })
})

describe('Spring press feedback and new-message-only entrance animation', () => {
    test('useSpringPress springs scale to 0.97 on pressIn and 1 on pressOut', () => {
        let hookResult!: ReturnType<typeof useSpringPress>
        const Harness = ({ disabled = false }: { disabled?: boolean }) => {
            hookResult = useSpringPress(disabled)
            return null
        }

        let renderer: any
        act(() => {
            renderer = create(<Harness />)
        })

        expect(
            (StyleSheet.flatten(hookResult.animatedStyle) as { transform?: unknown }).transform
        ).toEqual([{ scale: 1 }])

        hookResult.onPressIn()
        expect(withSpring).toHaveBeenCalledWith(0.97, expect.objectContaining({ damping: 18 }))
        expect(mockSharedScaleSet).toHaveBeenCalledWith(0.97)

        hookResult.onPressOut()
        expect(withSpring).toHaveBeenCalledWith(1, expect.objectContaining({ damping: 18 }))
        expect(mockSharedScaleSet).toHaveBeenCalledWith(1)

        act(() => renderer.unmount())
    })

    test('ChatWindow does not animate existing history on initial load, only newly added messages', () => {
        jest.useFakeTimers()
        let renderer: any
        act(() => {
            renderer = create(<ChatWindow chatId={1} />)
        })

        // Initial load: both existing messages have animateEntrance = false
        expect(mockChatItemRenderCalls).toEqual([
            { entryId: 2, animateEntrance: false },
            { entryId: 1, animateEntrance: false },
        ])

        mockChatItemRenderCalls.length = 0
        mockEntryIds = [{ id: 3 }, { id: 2 }, { id: 1 }]
        act(() => {
            renderer.update(<ChatWindow chatId={1} />)
        })

        // Newly added id=3 animates; existing ids 2 and 1 do not
        expect(mockChatItemRenderCalls).toEqual([
            { entryId: 3, animateEntrance: true },
            { entryId: 2, animateEntrance: false },
            { entryId: 1, animateEntrance: false },
        ])

        // After settling, animateEntrance clears so scrolling/remounting won't re-animate
        mockChatItemRenderCalls.length = 0
        act(() => {
            jest.advanceTimersByTime(650)
        })
        expect(mockChatItemRenderCalls).toEqual([
            { entryId: 3, animateEntrance: false },
            { entryId: 2, animateEntrance: false },
            { entryId: 1, animateEntrance: false },
        ])

        jest.useRealTimers()
        act(() => renderer.unmount())
    })

    test('ListButton applies spring scale animation on pressIn and pressOut', () => {
        let renderer: any
        act(() => {
            renderer = create(<ListButton active={false} onPress={jest.fn()} />)
        })

        const pressable = renderer.root.findByType('AnimatedPressable')
        act(() => {
            pressable.props.onPressIn({})
        })
        expect(withSpring).toHaveBeenCalledWith(0.97, expect.objectContaining({ damping: 18 }))

        act(() => {
            pressable.props.onPressOut({})
        })
        expect(withSpring).toHaveBeenCalledWith(1, expect.objectContaining({ damping: 18 }))

        act(() => renderer.unmount())
    })
})
