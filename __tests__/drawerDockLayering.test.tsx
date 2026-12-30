import React, { act } from 'react'
import { StyleSheet } from 'react-native'

import Drawer from '../components/views/Drawer'
import CharacterList from '../screens/CharacterListScreen/CharacterList'

let mockCapturedDockProps: any = null
let mockCapturedGradientProps: any = null

jest.mock('expo-router', () => ({
    Stack: { Screen: () => null },
    useFocusEffect: jest.fn(),
    usePathname: () => '/',
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, d?: string) => d ?? k }),
}))

jest.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({ top: 0, bottom: 16, left: 0, right: 0 }),
}))

jest.mock('react-native-gesture-handler', () => ({
    GestureDetector: ({ children }: any) => children,
    Gesture: {
        Fling: () => ({
            direction: function () { return this },
            onEnd: function () { return this },
            runOnJS: function () { return this },
            enabled: function () { return this },
        }),
        Simultaneous: () => ({}),
    },
}))

jest.mock('react-native-reanimated', () => {
    const ReactMod = require('react')
    return {
        __esModule: true,
        default: {
            View: ({ children, ...p }: any) => ReactMod.createElement('AnimatedView', p, children),
            FlatList: ({ children, ...p }: any) => ReactMod.createElement('AnimatedFlatList', p, children),
        },
        useSharedValue: (v: unknown) => ({ value: v }),
        useAnimatedScrollHandler: () => jest.fn(),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        withTiming: (v: unknown) => v,
        LinearTransition: { duration: () => ({}) },
        Easing: { out: () => () => 0, quad: () => 0 },
        SlideInLeft: { duration: () => ({ easing: () => ({}) }) },
        SlideInRight: { duration: () => ({ easing: () => ({}) }) },
        SlideInUp: { duration: () => ({ easing: () => ({}) }) },
        SlideInDown: { duration: () => ({ easing: () => ({}) }) },
        SlideOutLeft: { duration: () => ({ easing: () => ({}) }) },
        SlideOutRight: { duration: () => ({ easing: () => ({}) }) },
        SlideOutUp: { duration: () => ({ easing: () => ({}) }) },
        SlideOutDown: { duration: () => ({ easing: () => ({}) }) },
    }
})

jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: require('../lib/theme/ThemeColor').DefaultColorSchemes.lavenderDark,
            spacing: { xs: 2, s: 4, sm: 6, m: 8, l: 12, xl: 16 },
            fontSize: { s: 12, m: 14, l: 16 },
            borderRadius: { s: 4, m: 8, l: 12, xl: 16 },
        }),
    },
}))

jest.mock('../lib/guides/state', () => ({
    useGuideState: (sel: (s: { active: null }) => unknown) => sel({ active: null }),
}))

jest.mock('../components/buttons/IconButton', () => () => null)
jest.mock('../components/views/FadeBackdrop', () => () => null)
jest.mock('../components/guides/GuideHost', () => () => null)
jest.mock('../components/guides/GuideTarget', () => ({ children }: any) => children)
jest.mock('../components/views/Alert', () => ({ __esModule: true, default: { alert: jest.fn() } }))
jest.mock('../components/views/BottomSheet', () => ({ useBottomSheetRef: () => ({ current: null }) }))
jest.mock('../components/views/InputSheet', () => () => null)
jest.mock('../components/views/GlassSurface', () => ({
    FloatingBottomGradient: (props: any) => {
        mockCapturedGradientProps = props
        return require('react').createElement('FloatingBottomGradient', props)
    },
}))
jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQueryAsync: () => ({ data: [], updatedAt: 1 }),
}))
jest.mock('../lib/state/characters', () => ({
    Characters: {
        db: {
            live: { cardListWindow: () => ({}) },
            folders: {
                ungroupedCount: () => ({}),
                liveList: () => ({}),
                setPinned: jest.fn(),
                rename: jest.fn(),
                remove: jest.fn(),
            },
        },
    },
}))
jest.mock('../lib/state/characters/selectionStore', () => ({
    useSelectionStore: (sel: any) => sel({ selectionMode: false, exitSelectionMode: jest.fn() }),
}))
jest.mock('../lib/state/characters/sortStore', () => ({
    useCharacterSortStore: (sel: any) =>
        sel({
            searchType: 'modified',
            searchOrder: 'desc',
            tagFilter: [],
            textFilter: '',
            showSearch: false,
            currentFolderId: undefined,
            setCurrentFolder: jest.fn(),
        }),
}))
jest.mock('../lib/state/Logger', () => ({ Logger: { info: jest.fn() } }))
jest.mock('../lib/state/TagHider', () => ({ TagHider: { useHiddenTags: () => [] } }))
jest.mock('../lib/utils/haptics', () => ({ triggerSelectionHaptic: jest.fn() }))
jest.mock('../screens/CharacterListScreen/CharacterListHeader', () => () => null)
jest.mock('../screens/CharacterListScreen/CharacterListing', () => () => null)
jest.mock('../screens/CharacterListScreen/CharactersEmpty', () => () => null)
jest.mock('../screens/CharacterListScreen/CharactersSearchEmpty', () => () => null)
jest.mock('../screens/CharacterListScreen/FolderListing', () => () => null)
jest.mock('../screens/CharacterListScreen/HomeHeaderBar', () => () => null)
jest.mock('../screens/CharacterListScreen/SelectionBar', () => () => null)
jest.mock('../screens/CharacterListScreen/FloatingDock', () => ({
    __esModule: true,
    default: (props: any) => {
        mockCapturedDockProps = props
        return require('react').createElement('FloatingDock', props)
    },
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    mockCapturedDockProps = null
    mockCapturedGradientProps = null
    Drawer.useDrawerStore.setState({ values: {} })
})

describe('Drawer overlay z-index and CharacterList dock visibility', () => {
    test('Drawer.Body layers above FloatingDock (zIndex > 50) when open', () => {
        act(() => {
            Drawer.useDrawerStore.getState().setShow(Drawer.ID.SETTINGS, true)
        })
        let renderer: any
        act(() => {
            renderer = create(<Drawer.Body drawerID={Drawer.ID.SETTINGS} />)
        })
        const rootView = renderer.root.findByType('View')
        expect(StyleSheet.flatten(rootView.props.style).zIndex).toBeGreaterThan(50)
        act(() => renderer.unmount())
    })

    test('CharacterList hides FloatingDock and FloatingBottomGradient when SETTINGS drawer opens and restores when closed', () => {
        let renderer: any
        act(() => {
            renderer = create(<CharacterList />)
        })
        expect(mockCapturedDockProps.hidden).toBe(false)
        expect(StyleSheet.flatten(mockCapturedDockProps.animatedStyle).opacity).toBe(1)
        expect(mockCapturedGradientProps.visible).toBe(true)

        act(() => {
            Drawer.useDrawerStore.getState().setShow(Drawer.ID.SETTINGS, true)
        })
        expect(mockCapturedDockProps.hidden).toBe(true)
        expect(StyleSheet.flatten(mockCapturedDockProps.animatedStyle).opacity).toBe(0)
        expect(mockCapturedGradientProps.visible).toBe(false)

        act(() => {
            Drawer.useDrawerStore.getState().setShow(Drawer.ID.SETTINGS, false)
        })
        expect(mockCapturedDockProps.hidden).toBe(false)
        expect(StyleSheet.flatten(mockCapturedDockProps.animatedStyle).opacity).toBe(1)
        expect(mockCapturedGradientProps.visible).toBe(true)

        act(() => renderer.unmount())
    })
})
