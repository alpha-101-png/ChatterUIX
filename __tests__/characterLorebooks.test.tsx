import React, { act } from 'react'
import { Image, TextInput } from 'react-native'

import ThemedButton from '../components/buttons/ThemedButton'
import CharacterLorebookPickerModal from '../components/lorebooks/CharacterLorebookPickerModal'
import AvatarViewer from '../components/views/AvatarViewer'
import { collectContext } from '../lib/engine/API/ContextBuilder'
import { useConnectionStore } from '../lib/engine/API/connectionStore'
import { defaultTemplates } from '../lib/engine/API/DefaultAPI'
import { getDataSources } from '../lib/engine/DataSources'
import { captureGenerationInputs } from '../lib/engine/generation/inputs'
import {
    getLorebookUsageCounts,
    useCharacterLorebooksStore,
} from '../lib/state/lorebooks/attachments'
import LorebookManagerScreen from '../screens/LorebookManagerScreen'

const mockMMKV = new Map<string, string | boolean>()
const mockRouterPush = jest.fn()
const mockSetShowViewer = jest.fn()
let mockPathname = '/chat'
let mockRootNavState: any = {
    index: 0,
    routes: [
        {
            name: '__root',
            state: { index: 1, routes: [{ name: 'index' }, { name: 'chat' }] },
        },
    ],
}
let mockActiveChatId: number | undefined = 42
let mockActiveCharacterId: number | undefined = 7
const mockCharacters = [
    { id: 7, name: 'Lyra', image_id: 10 },
    { id: 8, name: 'Soren', image_id: null },
]
const mockLiveLorebooks = [
    { id: 1, name: 'Arcane Codex', description: '', active: true, token_budget: 200, entryCount: 3 },
    { id: 2, name: 'City Guide', description: '', active: false, token_budget: 150, entryCount: 1 },
    { id: 3, name: 'Dragon Bestiary', description: '', active: true, token_budget: 300, entryCount: 0 },
]
const mockLorebookEntries: Record<number, any[]> = {
    1: [
        {
            id: 11,
            lorebook_id: 1,
            name: 'Mana',
            content: 'Mana flows through silver veins.',
            keys: ['mana'],
            secondary_keys: [],
            selective: false,
            constant: true,
            case_sensitive: false,
            enable: true,
            priority: 100,
            insertion_order: 100,
            comment: '',
        },
    ],
    2: [
        {
            id: 22,
            lorebook_id: 2,
            name: 'Harbor',
            content: 'The harbor closes at dusk.',
            keys: ['harbor'],
            secondary_keys: [],
            selective: false,
            constant: true,
            case_sensitive: false,
            enable: true,
            priority: 100,
            insertion_order: 100,
            comment: '',
        },
    ],
    3: [],
}

jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }))
jest.mock('../lib/utils/File', () => ({ readBase64Async: jest.fn() }))
jest.mock('react-native-keyboard-controller', () => ({
    KeyboardAwareScrollView: ({ children, ...p }: any) =>
        require('react').createElement('KeyboardAwareScrollView', p, children),
}))
jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('expo-router', () => ({
    useRouter: () => ({ push: mockRouterPush }),
    usePathname: () => mockPathname,
    useRootNavigationState: () => mockRootNavState,
}))
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown> | string) => {
            if (typeof opts === 'string') return opts
            if (key === 'lorebook.buttonWithCount') return `Lorebooks (${opts?.count})`
            if (key === 'lorebook.title') return 'Lorebooks'
            if (key === 'lorebook.activeInCurrentChat') return 'Active in current chat'
            if (key === 'lorebook.assignedCharacters.title') return 'Assigned Characters'
            if (key === 'lorebook.assignedCharacters.empty') return 'No characters found.'
            if (key === 'lorebook.picker.attachedCount') return `${opts?.count} attached`
            if (key === 'lorebook.picker.entryCount') {
                return opts?.count === 1 ? '1 entry' : `${opts?.count} entries`
            }
            if (key === 'lorebook.usage.unassigned') return 'Unassigned'
            if (key === 'lorebook.usage.charCount') {
                return opts?.count === 1 ? '1 char' : `${opts?.count} chars`
            }
            if (key === 'common.actions.edit') return 'Edit'
            if (key === 'common.actions.close') return 'Close'
            if (key === 'common.actions.clear') return 'Clear'
            if (opts?.defaultValue && typeof opts.defaultValue === 'string') {
                return opts.defaultValue
                    .replaceAll('{{name}}', String(opts.name ?? ''))
                    .replaceAll('{{count}}', String(opts.count ?? ''))
            }
            return key
        },
    }),
}))
jest.mock('i18next', () => ({ t: (key: string) => key }))
jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: (key: string) => {
            const val = mockMMKV.get(key)
            return typeof val === 'boolean' ? val : undefined
        },
        getString: (key: string) => {
            const val = mockMMKV.get(key)
            return typeof val === 'string' ? val : undefined
        },
        set: (key: string, val: string | boolean) => mockMMKV.set(key, val),
        remove: (key: string) => mockMMKV.delete(key),
    },
    createMMKVStorage: () => ({
        getItem: (key: string) => {
            const val = mockMMKV.get(key)
            return typeof val === 'string' ? val : null
        },
        setItem: (key: string, val: string) => mockMMKV.set(key, val),
        removeItem: (key: string) => mockMMKV.delete(key),
    }),
}))
jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: require('../lib/theme/ThemeColor').DefaultColorSchemes.lavenderDark,
            borderRadius: { s: 4, m: 8, l: 12, xl: 16 },
            borderWidth: { s: 0.5, m: 1 },
            fontSize: { s: 12, m: 14, l: 16, xl: 20 },
            spacing: { s: 4, sm: 6, m: 8, l: 12, xl: 16, xl2: 20 },
            iconSize: { button: 20, buttonLabel: 18, empty: 36 },
        }),
    },
}))
jest.mock('../lib/utils/chatFont', () => ({
    useChatFontFamily: () => 'CustomTestFont',
}))
jest.mock('../lib/hooks/liveQuery', () => ({
    useLiveQueryAsync: (query: any, opts?: { key?: unknown[]; enabled?: boolean }) => {
        if (opts?.enabled === false) {
            return { data: [] }
        }
        if (opts?.key?.[0] === 'lorebook-picker-list') {
            return { data: mockCurrentLibrary }
        }
        if (opts?.key?.[0] === 'lorebook-list') {
            return { data: mockCurrentLibrary }
        }
        if (opts?.key?.[0] === 'active-lorebooks-list') {
            return { data: mockCurrentLibrary }
        }
        if (opts?.key?.[0] === 'lorebook-assigned-characters') {
            const ids = Array.isArray(opts?.key?.[2]) ? (opts.key[2] as number[]) : []
            return {
                data: mockCharacters.filter((c) => ids.includes(c.id)),
            }
        }
        return { data: [] }
    },
}))
jest.mock('../lib/state/lorebooks/state', () => ({
    useLorebookPreferenceStore: {
        getState: () => ({ insertionLocation: 'afterSystem', insertionDepth: 0 }),
    },
}))
jest.mock('../lib/state/lorebooks/db', () => ({
    db: {
        query: {
            lorebooksByIds: jest.fn(async (ids: number[]) =>
                mockLiveLorebooks.filter((book) => ids.includes(book.id))
            ),
            lorebookEntryList: jest.fn(async (id: number) => mockLorebookEntries[id] ?? []),
        },
        mutate: {
            createLorebook: jest.fn(),
            deleteLorebook: jest.fn(async (id: number) => {
                require('../lib/state/lorebooks/attachments')
                    .useCharacterLorebooksStore.getState()
                    .pruneLorebook(id)
            }),
        },
        live: {
            lorebookList: () => ({ kind: 'list' }),
            lorebookListWithEntryCounts: () => ({ kind: 'list-with-counts' }),
        },
    },
}))
jest.mock('../lib/state/lorebooks', () => {
    const active = require('../lib/state/lorebooks/active')
    const attachments = require('../lib/state/lorebooks/attachments')
    const { db } = require('../lib/state/lorebooks/db')
    return {
        ...active,
        ...attachments,
        Lorebooks: {
            useAttachmentsStore: attachments.useCharacterLorebooksStore,
            useAttachedIds: attachments.useAttachedLorebookIds,
            useUsageCount: attachments.useLorebookUsageCount,
            useAssignedCharacterIds: attachments.useLorebookAssignedCharacterIds,
            useActive: active.useActiveLorebooks,
            useChatOpen: active.useHasOpenChat,
            getActiveIds: active.getActiveLorebookIds,
            importFromJSON: jest.fn(),
            exportToJSON: jest.fn(),
            db,
        },
    }
})
jest.mock('../lib/state/AuthorNotes', () => ({
    AuthorNotes: { db: { query: { getActiveNotes: jest.fn(async () => []) } } },
}))
jest.mock('../lib/state/Macros', () => ({
    getActiveMacros: () => ({ char: 'Lyra', user: 'Alex' }),
    replaceMacros: (text: string) => text,
}))
jest.mock('../lib/state/AppMode', () => ({
    useAppModeStore: { getState: () => ({ appMode: 'remote' }) },
}))
jest.mock('../lib/state/Logger', () => ({
    Logger: { info: jest.fn(), warn: jest.fn(), warnToast: jest.fn(), errorToast: jest.fn() },
}))
jest.mock('../lib/summaries/db', () => ({ summaryList: () => ({ all: () => [] }) }))
jest.mock('../lib/summaries/settingsStore', () => ({
    useSummarySettingsStore: { getState: () => ({ enabled: false }) },
}))
jest.mock('../lib/engine/API/connectionStore', () => ({
    useConnectionStore: { getState: jest.fn() },
}))
jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaPreferencesStore: { getState: () => ({ config: { context_length: 4096 } }) },
        useLlamaModelStore: { getState: () => ({ tokenLength: async () => 1 }) },
    },
}))
jest.mock('../lib/engine/Tokenizer', () => ({
    Tokenizer: {
        getTokenizer: () => async (text: string) => text.length,
        useTokenizerState: { getState: () => ({ model: { tokenize: async (t: string) => ({ tokens: new Array(t.length) }) } }) },
    },
}))
jest.mock('../lib/hooks/TextFilter', () => ({
    useTextFilterStore: { getState: () => ({ sendFilteredText: true, filter: [] }) },
}))
jest.mock('../lib/state/characters', () => ({
    Characters: {
        getCardImageUri: (id: number) => `file:///cards/${id}.png`,
        db: {
            live: {
                card: () => ({ sync: () => mockActiveCharacter }),
                cardsByIds: (ids: number[]) => ({ kind: 'cards-by-ids', ids }),
            },
        },
        useCharacterState: (selector: (s: any) => unknown) =>
            selector({ id: mockActiveCharacterId, card: mockActiveCharacter }),
        useUserStore: Object.assign(
            (selector: (s: any) => unknown) => selector({ id: 99, card: mockActiveUser }),
            { getState: () => ({ id: 99, card: mockActiveUser }) }
        ),
    },
}))
jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChatState: Object.assign(
            (selector: (s: any) => unknown) => selector({ id: mockActiveChatId }),
            { getState: () => ({ id: mockActiveChatId }) }
        ),
        db: {
            live: {
                chat: () => ({ sync: () => ({ messages: [] }) }),
                historyPage: () => ({ sync: () => [] }),
            },
            query: {
                chatRow: (id: number) => ({ id, character_id: 7 }),
                historyCutoff: () => undefined,
                historyStats: () => ({
                    tokens: 0,
                    imageTokens: 0,
                    nameTokens: 0,
                    messageCount: 0,
                    userCount: 0,
                }),
            },
        },
        actions: { countMessageTokens: async () => 0 },
    },
}))
jest.mock('../lib/state/components/AvatarViewer', () => ({
    useAvatarViewerStore: (selector: (s: any) => unknown) =>
        selector({ showViewer: mockViewerVisible, setShow: mockSetShowViewer, isUser: mockViewerIsUser }),
}))
jest.mock('../lib/state/Instructs', () => ({
    commonStopStrings: [],
    defaultSystemPromptFormat: '{{system_prompt}}',
    Instructs: {
        defaultInstruct: {
            system_prompt: 'System',
            system_prompt_format: '{{system_prompt}}',
            system_prefix: '',
            system_suffix: '',
            input_prefix: '',
            input_suffix: '',
            output_prefix: '',
            last_output_prefix: '',
            output_suffix: '',
            user_alignment_message: '',
            stop_sequence: '',
            names: false,
            use_common_stop: false,
            examples: false,
            personality: false,
            scenario: false,
            timestamp: false,
            hide_think_tags: true,
        },
        useInstruct: { getState: () => ({ data: undefined }) },
    },
}))
jest.mock('../lib/state/samplerStore', () => ({
    getCurrentSampler: () => require('../lib/constants/SamplerData').defaultSamplerConfig,
}))
jest.mock('../components/views/FadeBackdrop', () => (props: any) =>
    require('react').createElement('FadeBackdrop', props)
)
jest.mock('../components/views/Avatar', () => (props: any) =>
    require('react').createElement('Avatar', props)
)
jest.mock('../components/views/Alert', () => ({
    __esModule: true,
    default: { alert: jest.fn() },
}))
jest.mock('../components/views/BottomSheet', () => ({
    useBottomSheetRef: () => ({ current: null }),
}))
jest.mock('../components/views/HeaderButton', () => () => null)
jest.mock('../components/views/HeaderTitle', () => () => null)
jest.mock('../components/views/InputSheet', () => () => null)
jest.mock('../components/views/ContextMenu', () => {
    const ReactMod = require('react')
    const Menu = ({ children }: any) => ReactMod.createElement('ContextMenu', null, children)
    Menu.Trigger = (p: any) => ReactMod.createElement('ContextMenuTrigger', p)
    Menu.Body = ({ children }: any) => ReactMod.createElement('ContextMenuBody', null, children)
    Menu.Button = (p: any) => ReactMod.createElement('ContextMenuButton', p)
    return { __esModule: true, default: Menu }
})
jest.mock('../components/input/ThemedSwitch', () => () => {
    throw new Error('Global lorebook switch must not be rendered in pure library mode')
})
jest.mock('../screens/LorebookManagerScreen/LorebookInfo', () => ({
    __esModule: true,
    default: () => null,
    useLorebookInfoState: () => ({ id: undefined, setId: jest.fn() }),
}))
jest.mock('../screens/LorebookManagerScreen/LorebookPreferenceEditor', () => () => null)
jest.mock('react-native-gesture-handler', () => ({
    FlatList: (props: any) => {
        const ReactMod = require('react')
        return ReactMod.createElement(
            'FlatList',
            props,
            (props.data ?? []).map((item: any) =>
                ReactMod.createElement(
                    ReactMod.Fragment,
                    { key: props.keyExtractor(item) },
                    props.renderItem({ item })
                )
            ),
            props.data?.length === 0 ? props.ListEmptyComponent : null
        )
    },
}))
jest.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children, ...p }: any) =>
        require('react').createElement('SafeAreaView', p, children),
}))
jest.mock('../components/icons/ThemedIcon', () => (props: any) =>
    require('react').createElement('ThemedIcon', props)
)
jest.mock('@react-native-vector-icons/ant-design/static', () => (props: any) =>
    require('react').createElement('AntDesign', props)
)
jest.mock('react-native-reanimated', () => {
    const ReactMod = require('react')
    const Animated = {
        View: ({ children, ...p }: any) => ReactMod.createElement('AnimatedView', p, children),
        createAnimatedComponent: (component: any) => component,
    }
    return {
        __esModule: true,
        default: Animated,
        FadeInDown: {},
        useSharedValue: (v: any) => ({ value: v, set: jest.fn() }),
        useAnimatedStyle: () => ({}),
        withTiming: (v: any) => v,
        withSpring: (v: any) => v,
        interpolateColor: (_v: any, _r: any, colors: any[]) => colors[0],
    }
})

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let mockCurrentLibrary = mockLiveLorebooks
let mockViewerVisible = true
let mockViewerIsUser = false
const mockActiveCharacter = {
    id: 7,
    name: 'Lyra',
    description: 'Mage',
    personality: '',
    scenario: '',
    mes_example: '',
    image_id: 10,
}
const mockActiveUser = { id: 99, name: 'Alex', description: 'Traveler', image_id: 20 }

beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => {
        success?.(320, 240)
    })
    mockMMKV.clear()
    mockCurrentLibrary = mockLiveLorebooks
    mockViewerVisible = true
    mockViewerIsUser = false
    useCharacterLorebooksStore.setState({ attachments: {} })
    jest.mocked(useConnectionStore.getState).mockReturnValue({
        connections: [{ ...defaultTemplates[0].defaultValues, configName: defaultTemplates[0].name, id: 'c1' }],
        activeConnectionId: 'c1',
        getTemplates: () => [defaultTemplates[0]],
    } as any)
})

describe('per-character lorebooks attachment store & cleanup', () => {
    test('deduplicates IDs, computes usage counts, and cleans up on lorebook or character delete', () => {
        const store = useCharacterLorebooksStore.getState()
        store.setAttached(7, ['1', '1', 2, 'invalid', -5])
        store.attach(8, 2)

        expect(useCharacterLorebooksStore.getState().getAttachedIds(7)).toEqual(['1', '2'])
        expect(getLorebookUsageCounts(useCharacterLorebooksStore.getState().attachments)).toEqual({
            '1': 1,
            '2': 2,
        })

        store.pruneLorebook(2)
        expect(useCharacterLorebooksStore.getState().getAttachedIds(7)).toEqual(['1'])
        expect(useCharacterLorebooksStore.getState().attachments['8']).toBeUndefined()

        store.removeCharacter(7)
        expect(useCharacterLorebooksStore.getState().attachments).toEqual({})
    })
})

describe('pure library prompt assembly & deduplication', () => {
    test('ignores legacy global active:true lorebooks when unattached and injects only attached books', async () => {
        // Books 1 and 3 have active:true, book 2 has active:false. Attach only book 2 to char 7.
        useCharacterLorebooksStore.setState({ attachments: { '7': ['2', '2'] } })

        const inputs = captureGenerationInputs(42, 'remote')
        const dataSources = await inputs.dataSources
        const result = await collectContext({
            apiConfig: defaultTemplates[0],
            apiValues: { ...defaultTemplates[0].defaultValues, configName: defaultTemplates[0].name },
            messages: [],
            character: mockActiveCharacter as any,
            instruct: inputs.instruct,
            user: mockActiveUser as any,
            tokenizer: async (text) => text.length,
            chatTokenizer: async () => 0,
            maxLength: 1000,
            cache: {
                userCounts: { otherParticipantName: 'Lyra', descriptionTokens: 0, personalityTokens: 0, scenarioTokens: 0, exampleTokens: 0 },
                characterCounts: { otherParticipantName: 'Alex', descriptionTokens: 0, personalityTokens: 0, scenarioTokens: 0, exampleTokens: 0 },
                instructCache: {
                    characterName: 'Lyra',
                    userName: 'Alex',
                    system_prompt_length: 6,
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
            dataSources: [...dataSources, ...dataSources],
            mode: 'chat',
        })

        expect(result.systemPrompt).toContain('The harbor closes at dusk.')
        expect(result.systemPrompt).not.toContain('Mana flows through silver veins.')
        expect(result.systemPrompt.match(/The harbor closes at dusk\./g)).toHaveLength(1)
    })

    test('getDataSources resolves characterId from chat row when not explicitly provided', async () => {
        useCharacterLorebooksStore.setState({ attachments: { '7': ['1'] } })
        const sources = await getDataSources(42, {
            macros: { char: 'Lyra', user: 'Alex' } as any,
            tokenizer: async (t) => t.length,
        })
        expect(sources.filter((s) => s.name === 'lorebook')).toHaveLength(1)
    })
})

describe('pure Lorebooks library screen', () => {
    test('renders usage badges without any global toggle switch, opens assigned-characters modal on tap, and keeps Unassigned non-interactive', async () => {
        useCharacterLorebooksStore.setState({ attachments: { '7': ['1'], '8': ['1'] } })
        let renderer: ReturnType<typeof create>
        await act(async () => {
            renderer = create(<LorebookManagerScreen />)
        })
        const textValues = renderer!
            .root.findAll((node: any) => typeof node.props?.children === 'string')
            .map((node: any) => node.props.children)
        expect(textValues).toContain('2 chars')
        expect(textValues).toContain('Unassigned')

        // Unassigned badge is not rendered as a button.
        expect(
            renderer!.root.findAllByProps({ accessibilityLabel: 'City Guide: Unassigned' })
        ).toHaveLength(0)

        // Tapping the assigned badge opens the read-only modal with Lyra and Soren.
        const assignedBadge = renderer!.root.findByProps({
            accessibilityLabel: 'Arcane Codex: 2 chars',
        })
        await act(async () => {
            assignedBadge.props.onPress()
        })

        const modalTexts = renderer!
            .root.findAll((node: any) => typeof node.props?.children === 'string')
            .map((node: any) => node.props.children)
        expect(modalTexts).toContain('Assigned Characters')
        expect(modalTexts).toContain('Lyra')
        expect(modalTexts).toContain('Soren')

        // Missing image_id falls back to empty URI string safely.
        const avatars = renderer!.root.findAllByType('Avatar')
        expect(avatars.map((a: any) => a.props.targetImage)).toEqual([
            'file:///cards/10.png',
            '',
        ])

        await act(async () => renderer!.unmount())
    })

    test('shows green dot and sorts active lorebooks first only when a chat is open (guards against stale IDs)', async () => {
        // Attach books 3 and 2 (reverse order of default [1, 2, 3]) to character 7.
        useCharacterLorebooksStore.setState({ attachments: { '7': ['3', '2'] } })

        // Case 1: /lorebooks pushed from an open chat (real Expo Router __root -> state.routes) -> books 2 and 3 sort before 1.
        mockPathname = '/lorebooks'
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
                            { name: 'lorebooks/index' },
                        ],
                    },
                },
            ],
        }
        mockActiveChatId = 42
        mockActiveCharacterId = 7
        let renderer: ReturnType<typeof create>
        await act(async () => {
            renderer = create(<LorebookManagerScreen />)
        })

        const openDots = renderer!.root
            .findAllByProps({ accessibilityLabel: 'Active in current chat' })
            .filter((node: any) => node.type === 'View')
        expect(openDots).toHaveLength(2)

        const openFlatList = renderer!.root.findByType('FlatList')
        // Secondary default order preserved within active group: [2, 3], then inactive: [1].
        expect(openFlatList.props.data.map((b: any) => b.id)).toEqual([2, 3, 1])

        // Case 2: /lorebooks opened from Home (no 'chat' route in __root.state.routes), even with stale chatId & characterId lingering -> zero active!
        mockRootNavState = {
            index: 0,
            routes: [
                {
                    name: '__root',
                    state: {
                        index: 1,
                        routes: [{ name: 'index' }, { name: 'lorebooks/index' }],
                    },
                },
            ],
        }
        await act(async () => {
            renderer!.update(<LorebookManagerScreen key="home" />)
        })
        expect(
            renderer!.root
                .findAllByProps({ accessibilityLabel: 'Active in current chat' })
                .filter((node: any) => node.type === 'View')
        ).toHaveLength(0)
        expect(renderer!.root.findByType('FlatList').props.data.map((b: any) => b.id)).toEqual([
            1, 2, 3,
        ])

        await act(async () => renderer!.unmount())
    })
})

describe('shared CharacterLorebookPickerModal & AvatarViewer', () => {
    test('filters case-insensitively, supports clear button, empty states, and immediate toggle persistence', async () => {
        let renderer: ReturnType<typeof create> | undefined
        const onClose = jest.fn()
        try {
            await act(async () => {
                renderer = create(
                    <CharacterLorebookPickerModal
                        visible
                        characterId={7}
                        characterName="Lyra"
                        onClose={onClose}
                    />
                )
            })

            const getRowLabels = () =>
                Array.from(
                    new Set(
                        renderer!
                            .root.findAllByProps({ accessibilityRole: 'checkbox' })
                            .map((node: any) => node.props.accessibilityLabel)
                            .filter(Boolean)
                    )
                )

            const searchInput = renderer!.root.findByType(TextInput)
            expect(searchInput.props.style).toEqual(
                expect.arrayContaining([expect.objectContaining({ fontFamily: 'CustomTestFont' })])
            )

            // Toggle Arcane Codex directly without a Save button.
            const arcaneRow = renderer!.root.findByProps({
                accessibilityLabel: 'Attach Arcane Codex',
            })
            await act(async () => {
                arcaneRow.props.onPress()
            })
            expect(useCharacterLorebooksStore.getState().getAttachedIds(7)).toEqual(['1'])

            // Case-insensitive search filters to City Guide.
            await act(async () => {
                searchInput.props.onChangeText('cItY')
            })
            expect(getRowLabels()).toEqual(['Attach City Guide'])

            // No match shows search empty state.
            await act(async () => {
                searchInput.props.onChangeText('zzzz')
            })
            expect(
                renderer!.root.findByProps({ children: 'No lorebooks match your search.' })
            ).toBeDefined()

            // Clear button resets search.
            const clearButton = renderer!.root.findByProps({ accessibilityLabel: 'Clear' })
            await act(async () => {
                clearButton.props.onPress()
            })
            expect(getRowLabels()).toEqual([
                'Detach Arcane Codex',
                'Attach City Guide',
                'Attach Dragon Bestiary',
            ])

            // Empty library shows library empty state.
            mockCurrentLibrary = []
            await act(async () => {
                renderer!.update(
                    <CharacterLorebookPickerModal
                        visible
                        characterId={7}
                        characterName="Lyra"
                        onClose={onClose}
                    />
                )
            })
            expect(
                renderer!.root.findByProps({
                    children:
                        'No lorebooks in your library yet. Create or import one in Lorebooks.',
                })
            ).toBeDefined()
        } finally {
            if (renderer) {
                await act(async () => {
                    renderer!.unmount()
                })
            }
        }
    })

    test('AvatarViewer omits Close button, shows balanced Edit and Lorebooks (count), and opens picker', async () => {
        useCharacterLorebooksStore.setState({ attachments: { '7': ['1', '2'] } })
        let renderer: ReturnType<typeof create> | undefined
        try {
            await act(async () => {
                renderer = create(<AvatarViewer />)
            })

            const buttons = renderer!.root.findAllByType(ThemedButton)
            const labels = buttons.map((b: any) => b.props.label)
            expect(labels).toEqual(['Edit', 'Lorebooks (2)'])
            expect(labels).not.toContain('Close')

            const lorebooksButton = buttons.find((b: any) => b.props.label === 'Lorebooks (2)')
            expect(lorebooksButton.props.iconName).toBe('book')
            await act(async () => {
                lorebooksButton.props.onPress()
            })

            const picker = renderer!.root.findByType(CharacterLorebookPickerModal)
            expect(picker.props.visible).toBe(true)
            expect(picker.props.characterId).toBe(7)
        } finally {
            if (renderer) {
                await act(async () => {
                    renderer!.unmount()
                })
            }
        }
    })
})
