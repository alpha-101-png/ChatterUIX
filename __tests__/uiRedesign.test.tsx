import React, { act } from 'react'
import { StyleSheet, TextInput } from 'react-native'

import SettingsGroup from '../components/settings/SettingsGroup'
import SettingsLink from '../components/settings/SettingsLink'
import SettingsDrawer from '../components/views/SettingsDrawer'
import RouteList from '../components/views/SettingsDrawer/RouteList'
import UserInfo from '../components/views/SettingsDrawer/UserInfo'
import { useSelectionStore } from '../lib/state/characters/selectionStore'
import { useCharacterSortStore } from '../lib/state/characters/sortStore'
import { useCharacterLorebooksStore } from '../lib/state/lorebooks/attachments'
import { DefaultColorSchemes } from '../lib/theme/ThemeColor'
import {
    getCardCatchlightStyle,
    getGlassSurfaceStyle,
    getSurfaceHairlineColor,
    withAlpha,
} from '../lib/theme/contrast'
import { getFriendlyTimeStamp } from '../lib/utils/Time'
import LanguageSettings from '../screens/AppSettingsScreen/LanguageSettings'
import CharacterActionsMenu from '../screens/CharacterListScreen/CharacterActionsMenu'
import FloatingDock from '../screens/CharacterListScreen/FloatingDock'
import HomeHeaderBar from '../screens/CharacterListScreen/HomeHeaderBar'

const mockRouterPush = jest.fn()
const mockOpenPicker = jest.fn()
const mockImportCards = jest.fn()
const mockSetPinned = jest.fn()
const mockSetDrawerShow = jest.fn()
const mockSetLorebookInfoId = jest.fn()
let mockPathname = '/'
let mockRootNavState: any = {
    index: 0,
    routes: [{ name: '__root', state: { index: 0, routes: [{ name: 'index' }] } }],
}
let mockChatId: number | undefined = undefined
let mockCharacterId: number | undefined = undefined
let mockDrawerValues: Record<string, boolean> = {}
let mockActiveTheme = DefaultColorSchemes.lavenderDark
let mockFolderData: { id: number; name: string; members: { character_id: number }[]; isPinned: boolean }[] =
    []
let mockLorebookData: { id: number; name: string }[] = []

jest.mock('@appconfig', () => ({
    __esModule: true,
    default: { expo: { version: '1.0' } },
}))

jest.mock('expo-router', () => ({
    useRouter: () => ({ push: mockRouterPush }),
    usePathname: () => mockPathname,
    useRootNavigationState: () => mockRootNavState,
    useFocusEffect: jest.fn(),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, defaultValue?: string | Record<string, unknown>) => {
            if (typeof defaultValue === 'string') return defaultValue
            if (
                defaultValue &&
                typeof defaultValue === 'object' &&
                typeof defaultValue.defaultValue === 'string'
            ) {
                return defaultValue.defaultValue
                    .replace('{{version}}', String(defaultValue.version ?? ''))
                    .replace('{{name}}', String(defaultValue.name ?? ''))
            }
            return key
        },
        i18n: { changeLanguage: jest.fn() },
    }),
}))

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('react-native-mmkv', () => ({
    useMMKVBoolean: () => [false, jest.fn()],
}))

jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: () => undefined,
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

jest.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}))

jest.mock('react-native-reanimated', () => {
    const ReactModule = require('react')
    return {
        __esModule: true,
        default: {
            View: (props: object) => ReactModule.createElement('AnimatedView', props),
        },
        useSharedValue: (value: unknown) => ({ value, set: jest.fn() }),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        withSpring: (value: unknown) => value,
        withTiming: (value: unknown) => value,
        interpolateColor: (_value: number, _input: number[], output: string[]) => output[0],
        FadeIn: { duration: () => ({}) },
        FadeOut: { duration: () => ({}) },
        FadeInUp: { duration: () => ({ easing: () => ({}) }) },
        SlideInLeft: {
            duration: () => ({ withInitialValues: () => ({ easing: () => ({}) }) }),
        },
        LinearTransition: { duration: () => ({}) },
        Easing: { out: () => () => 0, exp: () => 0 },
    }
})

jest.mock('../lib/components/AnimatedComponents', () => ({
    AnimatedPressable: (props: object) =>
        require('react').createElement('AnimatedPressable', props),
}))

jest.mock('@react-native-vector-icons/ant-design/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('AntDesign', props),
}))

jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: mockActiveTheme,
            spacing: { xs: 2, s: 4, sm: 6, m: 8, l: 12, xl: 16, xl2: 24, xl3: 32 },
            borderWidth: { s: 1, m: 2 },
            borderRadius: { s: 4, m: 8, l: 12, xl: 16, xl2: 24, xl3: 32 },
            fontSize: { s: 12, m: 14, l: 16, xl: 18, xl2: 20, xl3: 24 },
            iconSize: { button: 24, buttonLabel: 20, empty: 60 },
        }),
    },
}))

jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQueryAsync: (_query: unknown, opts?: { key?: unknown[] }) => {
        if (opts?.key?.[0] === 'active-lorebooks-list') {
            return { data: mockLorebookData }
        }
        return { data: mockFolderData }
    },
}))

jest.mock('../lib/state/AppMode', () => ({
    useAppMode: () => ({ appMode: 'remote', setAppMode: jest.fn() }),
    useAppModeStore: (selector: (s: { appMode: 'remote' | 'local' }) => unknown) =>
        selector({ appMode: 'remote' }),
}))

jest.mock('../lib/hooks/ActiveConnection', () => ({
    useActiveConnection: () => ({ activeConnection: undefined, activeTemplate: undefined }),
}))

jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaModelStore: (selector: (s: { model?: unknown }) => unknown) =>
            selector({ model: undefined }),
        useLlamaPreferencesStore: (selector: (s: { lastModel?: unknown }) => unknown) =>
            selector({ lastModel: undefined }),
    },
}))

jest.mock('../lib/engine/API/connectionStore', () => ({
    useConnectionStore: (selector: (s: { setActiveConnection: jest.Mock }) => unknown) =>
        selector({ setActiveConnection: jest.fn() }),
}))

jest.mock('../lib/state/Instructs', () => ({
    Instructs: {
        useInstruct: (selector: (s: { load: jest.Mock }) => unknown) =>
            selector({ load: jest.fn() }),
    },
}))

jest.mock('../lib/state/samplerStore', () => ({
    useSamplerStore: (selector: (s: { setCurrentConfig: jest.Mock }) => unknown) =>
        selector({ setCurrentConfig: jest.fn() }),
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChat: () => ({ setId: jest.fn() }),
        useChatState: (selector: (s: { id?: number }) => unknown) =>
            selector({ id: mockChatId }),
        actions: { createChat: jest.fn(async () => 99) },
    },
}))

jest.mock('../lib/state/characters', () => ({
    Characters: {
        getCardImageUri: (id: number) => `/cards/${id}.png`,
        useUserStore: (
            selector: (s: { card?: { name: string; image_id: number }; setCard: jest.Mock }) => unknown
        ) => selector({ card: { name: 'Aria', image_id: 7 }, setCard: jest.fn() }),
        useCharacterState: (selector: (s: { id?: number; setCard: jest.Mock }) => unknown) =>
            selector({ id: mockCharacterId, setCard: jest.fn() }),
        actions: {
            importCards: (...args: unknown[]) => mockImportCards(...args),
            deleteCard: jest.fn(),
            duplicateCard: jest.fn(),
        },
        db: {
            folders: {
                liveList: jest.fn(),
                create: jest.fn(),
            },
            create: {
                blankCard: jest.fn(async () => 42),
            },
            update: {
                setPinned: (...args: unknown[]) => mockSetPinned(...args),
            },
        },
    },
}))

jest.mock('../lib/state/lorebooks/db', () => ({
    db: {
        live: {
            lorebookList: () => ({ kind: 'lorebook-list' }),
        },
    },
}))

jest.mock('../lib/state/lorebooks', () => {
    const active = require('../lib/state/lorebooks/active')
    const attachments = require('../lib/state/lorebooks/attachments')
    return {
        ...active,
        ...attachments,
    }
})

jest.mock('../screens/LorebookManagerScreen/LorebookInfo', () => ({
    __esModule: true,
    useLorebookInfoState: Object.assign(
        () => ({ id: undefined, setId: mockSetLorebookInfoId }),
        { getState: () => ({ setId: mockSetLorebookInfoId }) }
    ),
}))

jest.mock('../lib/state/characters/importState', () => ({
    useCharacterImportState: (selector: (s: { isImporting: boolean }) => unknown) =>
        selector({ isImporting: false }),
}))

jest.mock('../lib/state/Logger', () => ({
    Logger: { info: jest.fn(), infoToast: jest.fn(), errorToast: jest.fn() },
}))

jest.mock('../components/guides/GuideHost', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/guides/GuideTarget', () => ({
    __esModule: true,
    default: ({ children, ...props }: any) =>
        require('react').createElement('GuideTarget', props, children),
}))

jest.mock('../components/views/Avatar', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('Avatar', props),
}))

jest.mock('../components/views/Drawer', () => {
    const ReactModule = require('react')
    const Body = ({ children, ...props }: any) =>
        ReactModule.createElement('DrawerBody', props, children)
    const Button = (props: any) => ReactModule.createElement('DrawerButton', props)
    const useDrawerStore = Object.assign(
        (selector: (s: { values: Record<string, boolean>; setShow: jest.Mock }) => unknown) =>
            selector({ values: mockDrawerValues, setShow: mockSetDrawerShow }),
        {
            getState: () => ({
                values: mockDrawerValues,
                setShow: mockSetDrawerShow,
            }),
        }
    )
    return {
        __esModule: true,
        default: {
            ID: { SETTINGS: 'settings' },
            Body,
            Button,
            useDrawerStore,
        },
    }
})

jest.mock('../components/views/EdgeFade', () => ({
    EdgeFadeScrollView: ({ children, ...props }: any) =>
        require('react').createElement('EdgeFadeScrollView', props, children),
}))

jest.mock('../components/views/BottomSheet', () => ({
    useBottomSheetRef: () => ({ current: { open: mockOpenPicker, close: jest.fn() } }),
}))

jest.mock('../components/views/InputSheet', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('InputSheet', props),
}))

jest.mock('../screens/CharacterListScreen/FolderPicker', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../components/input/SelectionSheet', () => ({
    __esModule: true,
    default: () => null,
}))

jest.mock('../i18n/i18n', () => ({
    supportedLanguages: [{ id: 'en', label: 'English' }],
    useLanguageStore: () => ({ language: 'en', setLanguage: jest.fn() }),
}))

jest.mock('../components/views/ContextMenu', () => {
    const ReactModule = require('react')
    const Root = ({ children, ...props }: any) =>
        ReactModule.createElement('ContextMenuRoot', props, children)
    const Trigger = ({ children, ...props }: any) =>
        ReactModule.createElement('ContextMenuTrigger', props, children)
    const Body = ({ children, ...props }: any) =>
        ReactModule.createElement('ContextMenuBody', props, children)
    const Button = (props: any) => ReactModule.createElement('ContextMenuButton', props)
    return {
        __esModule: true,
        default: Object.assign(Root, { Trigger, Body, Button }),
    }
})

jest.mock('../components/buttons/SupportButton', () => ({
    __esModule: true,
    default: () => require('react').createElement('SupportButton'),
}))

jest.mock('../components/views/Alert', () => ({
    __esModule: true,
    default: { alert: jest.fn() },
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    jest.clearAllMocks()
    mockActiveTheme = DefaultColorSchemes.lavenderDark
    mockFolderData = []
    mockLorebookData = [
        { id: 1, name: 'Arcane Codex' },
        { id: 2, name: 'City Guide' },
    ]
    mockPathname = '/'
    mockRootNavState = {
        index: 0,
        routes: [{ name: '__root', state: { index: 0, routes: [{ name: 'index' }] } }],
    }
    mockChatId = undefined
    mockCharacterId = undefined
    mockDrawerValues = {}
    act(() => {
        useCharacterLorebooksStore.setState({ attachments: {} })
        useSelectionStore.setState({ selectionMode: false, selectedIds: [] })
        useCharacterSortStore.setState({
            showSearch: false,
            textFilter: '',
            tagFilter: [],
            currentFolderId: undefined,
        })
    })
})

describe('Theme surface elevation helpers', () => {
    test('derives subtle alpha hairlines dynamically for dark and light themes without hardcoded colors', () => {
        expect(withAlpha('#123', 0.08)).toBe('rgba(17, 34, 51, 0.08)')
        expect(getSurfaceHairlineColor(DefaultColorSchemes.lavenderDark)).toBe(
            'rgba(244, 244, 244, 0.08)'
        )
        expect(getSurfaceHairlineColor(DefaultColorSchemes.lavenderLight)).toBe(
            'rgba(37, 33, 50, 0.06)'
        )

        const darkGlass = getGlassSurfaceStyle(DefaultColorSchemes.lavenderDark)
        expect(darkGlass.backgroundColor).toBe('rgba(38, 34, 46, 0.8)')
        expect(darkGlass.borderWidth).toBe(1)
        expect(darkGlass.overflow).toBe('hidden')
        expect(darkGlass.borderTopColor).toBe('rgba(244, 244, 244, 0.22)')

        const lightGlass = getGlassSurfaceStyle(DefaultColorSchemes.lavenderLight)
        expect(lightGlass.backgroundColor).toBe('rgba(255, 255, 255, 0.8)')
        expect(lightGlass.borderTopColor).toBe('rgba(37, 33, 50, 0.16)')

        const cardCatchlight = getCardCatchlightStyle(DefaultColorSchemes.lavenderDark)
        expect(cardCatchlight.borderTopWidth).toBe(1)
        expect(cardCatchlight.borderTopColor).toBe('rgba(244, 244, 244, 0.07)')
    })

    test('getFriendlyTimeStamp formats same-day timestamps without seconds', () => {
        const now = Date.now()
        const formatted = getFriendlyTimeStamp(now - 5000)
        // Must include hours:minutes without trailing :SS seconds.
        expect(formatted).toMatch(/\d{1,2}:\d{2}/)
        expect(formatted).not.toMatch(/:\d{2}:\d{2}/)
    })
})

describe('Navigation Drawer redesign', () => {
    test('UserInfo renders a compact horizontal persona row with Switch Persona hint and navigates to /users', () => {
        let renderer: any
        act(() => {
            renderer = create(<UserInfo />)
        })

        const pressable = renderer.root.findByType('AnimatedPressable')
        expect(StyleSheet.flatten(pressable.props.style).flexDirection).toBe('row')
        const texts = pressable.findAllByType('Text').map((node: any) => node.props.children)
        expect(texts).toEqual(['Aria', 'Switch Persona'])
        expect(pressable.findByType('AntDesign').props.name).toBe('right')

        pressable.props.onPress()
        expect(mockRouterPush).toHaveBeenCalledWith('/users')
        act(() => renderer.unmount())
    })

    test('SettingsDrawer omits SupportButton, pins FE Alpha v1.0 footer, and groups RouteList links cleanly without duplicates', () => {
        let renderer: any
        act(() => {
            renderer = create(<SettingsDrawer />)
        })

        expect(renderer.root.findAllByType('SupportButton')).toHaveLength(0)

        const drawerTexts = renderer.root
            .findAllByType('Text')
            .map((node: any) => node.props.children)
            .flat()
        expect(drawerTexts).toContain('FE Alpha v1.0')
        expect(drawerTexts).not.toContain('Support ChatterUI')

        let routeRenderer: any
        act(() => {
            routeRenderer = create(<RouteList />)
        })
        const routeLabels = routeRenderer.root
            .findAllByType('Text')
            .map((node: any) => node.props.children)
        const expectedRoutes = [
            'MODEL & PROMPT',
            'navigation.api',
            'navigation.sampler',
            'navigation.formatting',
            'summary.settings',
            'navigation.lorebooks',
            'navigation.tts',
            'APP',
            'navigation.settings',
            'navigation.logs',
            'navigation.about',
            ...(__DEV__ ? ['navigation.dev_tests'] : []),
        ]
        expect(routeLabels).toEqual(expectedRoutes)
        expect(routeLabels).not.toContain('navigation.dataSources')
        expect(new Set(routeLabels).size).toBe(routeLabels.length)

        act(() => {
            renderer.unmount()
            routeRenderer.unmount()
        })
    })

    test('Lorebooks chevron expands/collapses independently, lists active lorebooks in open chat, avoids duplicate info push, and shows muted empty states otherwise', () => {
        let renderer: any

        // Case 1: outside a chat (even with stale IDs lingering) -> "No chat open"
        mockRootNavState = {
            index: 0,
            routes: [{ name: '__root', state: { index: 0, routes: [{ name: 'index' }] } }],
        }
        mockChatId = 42
        mockCharacterId = 7
        useCharacterLorebooksStore.setState({ attachments: { '7': ['1', '2'] } })
        act(() => {
            renderer = create(<RouteList />)
        })

        // Label tap navigates to /lorebooks without toggling expansion.
        const lorebooksLink = renderer.root.findByProps({ accessibilityLabel: 'navigation.lorebooks' })
        act(() => {
            lorebooksLink.props.onPress()
        })
        expect(mockRouterPush).toHaveBeenCalledWith('/lorebooks')
        mockRouterPush.mockClear()

        const chevron = renderer.root.findByProps({ accessibilityLabel: 'Toggle active lorebooks' })
        expect(chevron.props.accessibilityState.expanded).toBe(false)

        act(() => {
            chevron.props.onPress()
        })
        expect(mockRouterPush).not.toHaveBeenCalled()
        expect(
            renderer.root.findAllByType('Text').map((n: any) => n.props.children)
        ).toContain('No chat open')

        // Case 2: chat route open (nested inside __root) with zero attached lorebooks -> "No active lorebooks"
        mockRootNavState = {
            index: 0,
            routes: [
                {
                    name: '__root',
                    state: { index: 1, routes: [{ name: 'index' }, { name: 'chat' }] },
                },
            ],
        }
        act(() => {
            useCharacterLorebooksStore.setState({ attachments: {} })
            renderer.update(<RouteList />)
        })
        expect(
            renderer.root.findAllByType('Text').map((n: any) => n.props.children)
        ).toContain('No active lorebooks')

        // Case 3: chat route open with attached lorebooks -> lists them, navigates to /lorebooks/info and closes drawer
        act(() => {
            useCharacterLorebooksStore.setState({ attachments: { '7': ['2', '1'] } })
            renderer.update(<RouteList />)
        })
        const cityRow = renderer.root.findByProps({ accessibilityLabel: 'City Guide' })
        act(() => {
            cityRow.props.onPress()
        })
        expect(mockSetLorebookInfoId).toHaveBeenCalledWith(2)
        expect(mockSetDrawerShow).toHaveBeenCalledWith('settings', false)
        expect(mockRouterPush).toHaveBeenCalledWith('/lorebooks/info')

        // Tapping another active lorebook while already on /lorebooks/info updates ID and closes drawer without pushing a duplicate route.
        act(() => renderer.unmount())
        mockPathname = '/lorebooks/info'
        mockRootNavState = {
            index: 0,
            routes: [
                {
                    name: '__root',
                    state: {
                        index: 2,
                        routes: [
                            { name: 'index' },
                            { name: 'chat' },
                            { name: 'lorebooks/info' },
                        ],
                    },
                },
            ],
        }
        mockRouterPush.mockClear()
        mockSetLorebookInfoId.mockClear()
        mockSetDrawerShow.mockClear()
        act(() => {
            renderer = create(<RouteList />)
        })
        act(() => {
            renderer.root
                .findByProps({ accessibilityLabel: 'Toggle active lorebooks' })
                .props.onPress()
        })
        const arcaneRow = renderer.root.findByProps({ accessibilityLabel: 'Arcane Codex' })
        act(() => {
            arcaneRow.props.onPress()
        })
        expect(mockSetLorebookInfoId).toHaveBeenCalledWith(1)
        expect(mockSetDrawerShow).toHaveBeenCalledWith('settings', false)
        expect(mockRouterPush).not.toHaveBeenCalled()

        act(() => renderer.unmount())
    })
})

describe('Home Screen dock, header search, and character row gestures', () => {
    test('FloatingDock renders split pills above safe area inset and toggles header search', () => {
        const navPending = { current: false }
        let renderer: any
        act(() => {
            renderer = create(<FloatingDock navigationPending={navPending} />)
        })

        const dockWrapper = renderer.root.findByType('AnimatedView')
        expect(dockWrapper.props.pointerEvents).toBe('box-none')
        const dockStyle = StyleSheet.flatten(dockWrapper.props.style)
        expect(dockStyle.bottom).toBe(28)
        expect(dockStyle.justifyContent).toBe('center')
        expect(dockStyle.columnGap).toBe(12)

        const searchBtn = renderer.root.findByProps({ accessibilityLabel: 'Search' })
        expect(searchBtn.findByType('AntDesign').props.name).toBe('search')
        act(() => {
            searchBtn.props.onPress()
        })
        expect(useCharacterSortStore.getState().showSearch).toBe(true)

        const importBtn = renderer.root.findByProps({ accessibilityLabel: 'Import From File' })
        expect(importBtn.findByType('AntDesign').props.name).toBe('download')
        act(() => {
            importBtn.props.onPress()
        })
        expect(mockImportCards).toHaveBeenCalledTimes(1)

        // When hidden (drawer open), dock disables pointer events and hides with opacity 0.
        act(() => {
            renderer.update(<FloatingDock navigationPending={navPending} hidden />)
        })
        const hiddenWrapper = renderer.root.findByType('AnimatedView')
        expect(hiddenWrapper.props.pointerEvents).toBe('none')
        expect(hiddenWrapper.props.accessibilityElementsHidden).toBe(true)
        expect(StyleSheet.flatten(hiddenWrapper.props.style).opacity).toBe(0)

        act(() => renderer.unmount())
    })

    test('HomeHeaderBar shows minimal title when closed and opens search input with clear/dismiss buttons', () => {
        jest.useFakeTimers()
        const focusSpy = jest.spyOn(TextInput.prototype as any, 'focus').mockImplementation(() => {})
        let renderer: any
        act(() => {
            renderer = create(<HomeHeaderBar />)
        })

        expect(renderer.root.findAllByType(TextInput)).toHaveLength(0)
        expect(renderer.root.findByType('Text').props.children).toBe('Chats')

        // Active folder changes do not duplicate the selected folder chip in the top header.
        act(() => {
            useCharacterSortStore.getState().setCurrentFolder(null)
        })
        expect(renderer.root.findByType('Text').props.children).toBe('Chats')

        act(() => {
            useCharacterSortStore.getState().setShowSearch(true)
        })
        act(() => {
            jest.advanceTimersByTime(100)
        })
        expect(focusSpy).toHaveBeenCalled()

        const input = renderer.root.findByType(TextInput)
        act(() => {
            input.props.onChangeText('Luna')
        })
        expect(useCharacterSortStore.getState().textFilter).toBe('Luna')

        const clearBtn = renderer.root.findByProps({ accessibilityLabel: 'Clear' })
        act(() => {
            clearBtn.props.onPress()
        })
        expect(useCharacterSortStore.getState().textFilter).toBe('')
        expect(useCharacterSortStore.getState().showSearch).toBe(true)

        const closeBtn = renderer.root.findByProps({ accessibilityLabel: 'Close' })
        act(() => {
            closeBtn.props.onPress()
        })
        expect(useCharacterSortStore.getState().showSearch).toBe(false)

        focusSpy.mockRestore()
        jest.useRealTimers()
        act(() => renderer.unmount())
    })

    test('CharacterActionsMenu activates selection mode on long-press and keeps quick actions on trailing button', () => {
        const navPending = { current: false }
        const character = {
            id: 7,
            name: 'Aria',
            image_id: 1,
            last_modified: 0,
            isPinned: false,
            tags: [],
            links: [],
            folderId: null,
            folderName: null,
        }

        let renderer: any
        act(() => {
            renderer = create(
                <CharacterActionsMenu character={character} navigationPending={navPending}>
                    {require('react').createElement('RowContent')}
                </CharacterActionsMenu>
            )
        })

        const rowPressable = renderer.root.findAll(
            (node: any) => typeof node.props?.onLongPress === 'function'
        )[0]
        expect(rowPressable).toBeDefined()
        const trailingTrigger = renderer.root.findByType('ContextMenuTrigger')
        expect(trailingTrigger.props.accessibilityLabel).toBe('Character actions')
        const menuButtons = renderer.root
            .findAllByType('ContextMenuButton')
            .map((b: any) => b.props.label)
        expect(menuButtons).toEqual(['Edit', 'Clone', 'Pin', 'Move to Folder', 'Select', 'Delete'])

        act(() => {
            rowPressable.props.onLongPress()
        })
        expect(useSelectionStore.getState().selectionMode).toBe(true)
        expect(useSelectionStore.getState().selectedIds).toEqual([7])

        act(() => renderer.unmount())
    })
})

describe('Settings card alignment and stepped surface styling', () => {
    test('SettingsLink and LanguageSettings cards share identical width, alignment, and low-opacity hairline styles', () => {
        let privacyRenderer: any
        let languageRenderer: any
        act(() => {
            privacyRenderer = create(
                <SettingsLink
                    href="/settings/privacy"
                    icon="lock"
                    title="Privacy"
                    description="App lock and access"
                />
            )
            languageRenderer = create(<LanguageSettings />)
        })

        const privacyButton = privacyRenderer.root.findByType('AnimatedPressable')
        const languageButton = languageRenderer.root.findByType('AnimatedPressable')
        const privacyStyle = StyleSheet.flatten(privacyButton.props.style)
        const languageStyle = StyleSheet.flatten(languageButton.props.style)

        expect(privacyStyle.width).toBe('100%')
        expect(languageStyle.width).toBe('100%')
        expect(privacyStyle.alignSelf).toBe('stretch')
        expect(languageStyle.alignSelf).toBe('stretch')
        expect(privacyStyle.marginHorizontal).toBe(0)
        expect(languageStyle.marginHorizontal).toBe(0)
        expect(privacyStyle.paddingHorizontal).toBe(languageStyle.paddingHorizontal)
        expect(privacyStyle.backgroundColor).toBe(DefaultColorSchemes.lavenderDark.neutral._200)
        expect(privacyStyle.borderWidth).toBe(StyleSheet.hairlineWidth)

        // Grouped mode merges rows inside SettingsGroup with 36x36 accent icon squares and flush alignment.
        let groupedRenderer: any
        act(() => {
            groupedRenderer = create(
                <SettingsGroup title="INTERFACE">
                    <SettingsLink
                        grouped
                        href="/settings/appearance"
                        icon="skin"
                        title="Appearance"
                        description="Themes, backgrounds and chat styling"
                    />
                    <LanguageSettings grouped />
                </SettingsGroup>
            )
        })
        const groupedButtons = groupedRenderer.root.findAllByType('AnimatedPressable')
        expect(groupedButtons).toHaveLength(2)
        const firstRowStyle = StyleSheet.flatten(groupedButtons[0].props.style)
        const secondRowStyle = StyleSheet.flatten(groupedButtons[1].props.style)
        expect(firstRowStyle.marginHorizontal).toBe(0)
        expect(secondRowStyle.marginHorizontal).toBe(0)
        expect(firstRowStyle.paddingHorizontal).toBe(secondRowStyle.paddingHorizontal)

        const groupedTexts = groupedRenderer.root
            .findAllByType('Text')
            .map((node: any) => node.props.children)
        expect(groupedTexts).toContain('INTERFACE')
        expect(groupedTexts).toContain('App display language')

        const iconBoxes = groupedRenderer.root
            .findAllByType('View')
            .filter((node: any) => StyleSheet.flatten(node.props.style)?.width === 36)
        expect(iconBoxes).toHaveLength(2)
        expect(StyleSheet.flatten(iconBoxes[0].props.style).height).toBe(36)
        expect(StyleSheet.flatten(iconBoxes[0].props.style).borderRadius).toBe(10)

        act(() => {
            privacyRenderer.unmount()
            languageRenderer.unmount()
            groupedRenderer.unmount()
        })
    })
})
