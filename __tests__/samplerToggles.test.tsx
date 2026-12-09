import * as Haptics from 'expo-haptics'
import React, { act } from 'react'
import { StyleSheet } from 'react-native'

import {
    defaultSamplerConfig,
    isSamplerEnabled,
    SamplerConfigData,
    SamplerID,
    Samplers,
} from '../lib/constants/SamplerData'
import { buildLocalPayload } from '../lib/engine/Local/payload'
import {
    fixSamplerConfig,
    migrateSamplerStore,
    parseImportedSamplerConfig,
    useSamplerStore,
} from '../lib/state/samplerStore'
import SamplerManagerScreen from '../screens/SamplerManagerScreen'

const mockMMKVBooleans = new Map<string, boolean>()

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-document-picker', () => ({
    getDocumentAsync: jest.fn(),
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: { defaultValue?: string; name?: string }) =>
            opts?.defaultValue ?? (opts?.name ? `${key}:${opts.name}` : key),
    }),
}))

jest.mock('i18next', () => ({ t: (key: string) => key }))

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

jest.mock('../lib/state/Logger', () => ({
    Logger: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        infoToast: jest.fn(),
        errorToast: jest.fn(),
        warnToast: jest.fn(),
    },
}))

jest.mock('../lib/state/Instructs', () => ({
    commonStopStrings: [],
    outputPrefixes: [],
}))

jest.mock('../lib/engine/LocalInference', () => ({
    localSamplerData: require('../lib/engine/Local/payload').localSamplerData,
}))

jest.mock('../lib/engine/Local/Model', () => ({
    KV: { useKVStore: { getState: () => ({ kvCacheLoaded: false }) } },
    Model: {},
}))

jest.mock('../db/db', () => ({
    db: {},
    sqliteDB: {},
}))

jest.mock('../lib/state/characters/links', () => ({
    CharacterLinks: { db: { delete: { linksByTarget: jest.fn() } } },
}))

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Assets: 'file:///assets/' },
    readStringAsync: jest.fn(),
    saveStringToDownload: jest.fn().mockResolvedValue(undefined),
    readBase64Async: jest.fn(),
}))

jest.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children, ...props }: any) =>
        require('react').createElement('SafeAreaView', props, children),
}))

jest.mock('react-native-keyboard-controller', () => ({
    KeyboardAwareScrollView: ({ children, ...props }: any) =>
        require('react').createElement('KeyboardAwareScrollView', props, children),
}))

jest.mock('@react-native-community/slider', () => {
    const ReactModule = require('react')
    return {
        __esModule: true,
        default: (props: any) => ReactModule.createElement('RNCommunitySlider', props),
    }
})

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
        useSharedValue: (initial: number) => ({ value: initial, set: jest.fn() }),
        useAnimatedStyle: (fn: () => unknown) => fn(),
        withSpring: jest.fn((value: number) => value),
        withTiming: jest.fn((value: number) => value),
        interpolateColor: jest.fn(
            (_value: number, _input: number[], output: string[]) => output[0]
        ),
        BounceIn: { duration: () => ({}) },
        ZoomIn: { duration: () => ({}) },
        ZoomOut: { duration: () => ({}) },
        Easing: { out: () => ({}), ease: {} },
    }
})

jest.mock(
    '@react-native-vector-icons/ant-design/static',
    () => (props: object) => require('react').createElement('AntDesign', props)
)
jest.mock(
    '@react-native-vector-icons/material-icons/static',
    () => (props: object) => require('react').createElement('MaterialIcons', props)
)

jest.mock('../lib/theme/ThemeManager', () => ({
    Theme: {
        useTheme: () => ({
            color: {
                primary: { _200: '#334499', _300: '#4455aa', _400: '#4466cc', _500: '#5566ff' },
                neutral: {
                    _100: '#111111',
                    _300: '#333333',
                    _400: '#444444',
                    _500: '#555555',
                    _600: '#666666',
                    _700: '#777777',
                },
                text: {
                    _100: '#ffffff',
                    _200: '#eeeeee',
                    _300: '#cccccc',
                    _400: '#aaaaaa',
                    _500: '#888888',
                    _600: '#777777',
                    _700: '#666666',
                },
                error: { _500: '#cc3333' },
            },
            spacing: { xs: 2, s: 4, m: 8, l: 12, xl: 16, xl2: 24 },
            fontSize: { s: 12, m: 14, l: 16 },
        }),
    },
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

let mockAppMode: 'remote' | 'local' = 'remote'

jest.mock('../lib/state/AppMode', () => ({
    useAppMode: () => ({ appMode: mockAppMode }),
}))

jest.mock('../components/views/HeaderTitle', () => () => null)
jest.mock('../components/views/HeaderButton', () => () => null)
jest.mock('../components/views/ContextUsage', () => () => null)
jest.mock('../components/views/ContextMenu', () => {
    const ContextMenu = ({ children }: any) => children
    ContextMenu.Trigger = () => null
    ContextMenu.Body = () => null
    ContextMenu.Button = () => null
    return ContextMenu
})
jest.mock('../components/views/BottomSheet', () => ({
    useBottomSheetRef: () => ({ current: null }),
}))
jest.mock('../components/views/InputSheet', () => () => null)
jest.mock('../components/input/DropdownSheet', () => () => null)
jest.mock('../components/views/Alert', () => ({ alert: jest.fn() }))

jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaModelStore: {
            getState: () => ({ context: undefined }),
        },
    },
}))

jest.mock('../lib/engine/generation/inputs', () => ({
    prepareGenerationContext: jest.fn(async () => ({
        character: { name: 'Char' },
        user: { name: 'User' },
        instruct: {
            system_prompt: 'sys',
            system_prompt_format: '{{system_prompt}}',
            system_prefix: '',
            system_suffix: '',
            input_prefix: 'User: ',
            input_suffix: '',
            output_prefix: 'Char: ',
            last_output_prefix: 'Char: ',
            output_suffix: '',
            user_alignment_message: '',
            stop_sequence: '',
            names: false,
            timestamp: false,
            hide_think_tags: true,
        },
        macros: { char: 'Char', user: 'User' },
        textFilter: { sendFilteredText: true, filter: [] },
        bypassContextLength: false,
        messages: [],
        tokenizer: async (text: string) => text.length,
        chatTokenizer: async () => 0,
        cache: {
            characterCounts: {
                descriptionTokens: 0,
                personalityTokens: 0,
                scenarioTokens: 0,
                exampleTokens: 0,
                otherParticipantName: 'User',
            },
            userCounts: {
                descriptionTokens: 0,
                personalityTokens: 0,
                scenarioTokens: 0,
                exampleTokens: 0,
                otherParticipantName: 'Char',
            },
            instructCache: {
                characterName: 'Char',
                userName: 'User',
                system_prompt_length: 3,
                system_prefix_length: 0,
                system_suffix_length: 0,
                input_prefix_length: 6,
                input_suffix_length: 0,
                output_prefix_length: 6,
                last_output_prefix_length: 6,
                output_suffix_length: 0,
                user_alignment_message_length: 0,
            },
        },
        dataSources: [],
    })),
}))

jest.mock('../lib/engine/API/ContextBuilder', () => ({
    buildChatCompletionContext: jest.fn(async () => [{ role: 'user', content: 'hi' }]),
    buildTextCompletionContext: jest.fn(async () => 'User: hi\nChar: '),
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    jest.clearAllMocks()
    mockMMKVBooleans.clear()
    mockAppMode = 'remote'
    useSamplerStore.setState({
        currentConfigId: 1,
        nextConfigId: 2,
        configList: [{ id: 1, name: 'Default', data: { ...defaultSamplerConfig } }],
    })
})

describe('Sampler schema, defaults, and backward compatibility', () => {
    test('top_k and repetition_penalty have the expected defaults and slider bounds', () => {
        expect(Samplers[SamplerID.TOP_K].values).toMatchObject({
            type: 'integer',
            min: 0,
            max: 200,
            default: 40,
            step: 1,
        })
        expect(Samplers[SamplerID.REPETITION_PENALTY].values).toMatchObject({
            type: 'float',
            min: 1,
            max: 2,
            default: 1.1,
            step: 0.01,
        })
        expect(defaultSamplerConfig[SamplerID.TOP_K]).toBe(40)
        expect(defaultSamplerConfig[SamplerID.REPETITION_PENALTY]).toBe(1.1)
    })

    test('isSamplerEnabled defaults to true when enabledSamplers or key is undefined', () => {
        expect(isSamplerEnabled(undefined, SamplerID.TOP_K)).toBe(true)
        expect(isSamplerEnabled({ enabledSamplers: undefined }, SamplerID.TOP_K)).toBe(true)
        expect(isSamplerEnabled({ enabledSamplers: {} }, SamplerID.TOP_K)).toBe(true)
        expect(
            isSamplerEnabled({ enabledSamplers: { [SamplerID.TOP_K]: true } }, SamplerID.TOP_K)
        ).toBe(true)
        expect(
            isSamplerEnabled({ enabledSamplers: { [SamplerID.TOP_K]: false } }, SamplerID.TOP_K)
        ).toBe(false)
    })

    test('fixSamplerConfig, migrateSamplerStore, and parseImportedSamplerConfig backfill missing top_k and repetition_penalty without breaking legacy presets', () => {
        const legacyRaw = JSON.stringify({
            [SamplerID.TEMPERATURE]: 0.65,
            [SamplerID.TOP_P]: 0.92,
        })
        const imported = parseImportedSamplerConfig(legacyRaw)
        expect(imported[SamplerID.TEMPERATURE]).toBe(0.65)
        expect(imported[SamplerID.TOP_P]).toBe(0.92)
        expect(imported[SamplerID.TOP_K]).toBe(40)
        expect(imported[SamplerID.REPETITION_PENALTY]).toBe(1.1)
        expect(imported.enabledSamplers).toBeUndefined()
        expect(isSamplerEnabled(imported, SamplerID.TEMPERATURE)).toBe(true)
        expect(isSamplerEnabled(imported, SamplerID.TOP_K)).toBe(true)

        const migratedV1 = migrateSamplerStore(
            {
                configList: [{ name: 'Legacy', data: { [SamplerID.TEMPERATURE]: 0.8 } }],
                currentConfigIndex: 0,
            },
            1
        )
        expect(migratedV1.configList[0].data[SamplerID.TOP_K]).toBe(40)
        expect(migratedV1.configList[0].data[SamplerID.REPETITION_PENALTY]).toBe(1.1)
        expect(migratedV1.configList[0].data[SamplerID.TEMPERATURE]).toBe(0.8)

        const withCustomToggle = fixSamplerConfig({
            [SamplerID.TEMPERATURE]: 0.9,
            [SamplerID.TOP_K]: 75,
            enabledSamplers: { [SamplerID.TOP_K]: false },
        } as Partial<SamplerConfigData>)
        expect(withCustomToggle[SamplerID.TOP_K]).toBe(75)
        expect(withCustomToggle[SamplerID.REPETITION_PENALTY]).toBe(1.1)
        expect(isSamplerEnabled(withCustomToggle, SamplerID.TOP_K)).toBe(false)
        expect(isSamplerEnabled(withCustomToggle, SamplerID.TEMPERATURE)).toBe(true)
    })
})

describe('Local llama.cpp payload builder respects sampler toggles', () => {
    const baseInputs = (samplers: SamplerConfigData) =>
        ({
            chatId: 1,
            mode: 'local',
            samplers,
            localConfig: { context_length: 4096, threads: 4 },
            useModelTemplate: false,
            stopSequence: ['STOP'],
            messages: [],
        }) as any

    test('includes top_k and penalty_repeat when enabled and omits disabled samplers completely', async () => {
        const enabledPayload = (await buildLocalPayload(
            baseInputs({ ...defaultSamplerConfig })
        )) as Record<string, unknown>
        expect(enabledPayload).toMatchObject({
            top_k: 40,
            penalty_repeat: 1.1,
            penalize_nl: true,
            temperature: 1,
        })

        const disabledPayload = (await buildLocalPayload(
            baseInputs({
                ...defaultSamplerConfig,
                [SamplerID.TEMPERATURE]: 0.72,
                [SamplerID.TOP_K]: 55,
                [SamplerID.REPETITION_PENALTY]: 1.25,
                enabledSamplers: {
                    [SamplerID.TOP_K]: false,
                    [SamplerID.REPETITION_PENALTY]: false,
                    [SamplerID.TEMPERATURE]: false,
                    [SamplerID.MIN_P]: false,
                },
            })
        )) as Record<string, unknown>

        expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'top_k')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'penalty_repeat')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'penalize_nl')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'temperature')).toBe(false)
        expect(Object.prototype.hasOwnProperty.call(disabledPayload, 'min_p')).toBe(false)
        expect(disabledPayload).toHaveProperty('top_p', 1)
    })
})

describe('SamplerManagerScreen UI toggle switches, dimming, state retention, and haptics', () => {
    test('renders switches for active samplers, preserves numeric values, dims/disables controls, and fires light haptics', () => {
        useSamplerStore.setState({
            currentConfigId: 1,
            nextConfigId: 2,
            configList: [
                {
                    id: 1,
                    name: 'Default',
                    data: {
                        ...defaultSamplerConfig,
                        [SamplerID.TEMPERATURE]: 0.85,
                        [SamplerID.TOP_K]: 40,
                        [SamplerID.REPETITION_PENALTY]: 1.15,
                    },
                },
            ],
        })

        let renderer: any
        act(() => {
            renderer = create(<SamplerManagerScreen />)
        })

        const tempToggle = renderer.root.findByProps({
            testID: `sampler-toggle-${SamplerID.TEMPERATURE}`,
        })
        const topKToggle = renderer.root.findByProps({
            testID: `sampler-toggle-${SamplerID.TOP_K}`,
        })
        const repPenToggle = renderer.root.findByProps({
            testID: `sampler-toggle-${SamplerID.REPETITION_PENALTY}`,
        })
        expect(tempToggle.props.value).toBe(true)
        expect(topKToggle.props.value).toBe(true)
        expect(repPenToggle.props.value).toBe(true)

        // Turn OFF temperature
        act(() => {
            tempToggle.props.onValueChange(false)
        })

        expect(Haptics.impactAsync).toHaveBeenCalledWith('light')
        const stateAfterOff = useSamplerStore.getState().configList[0].data
        expect(stateAfterOff.enabledSamplers?.[SamplerID.TEMPERATURE]).toBe(false)
        // Numeric value remains preserved in state!
        expect(stateAfterOff[SamplerID.TEMPERATURE]).toBe(0.85)

        const controlWrapper = renderer.root.findByProps({
            testID: `sampler-control-${SamplerID.TEMPERATURE}`,
        })
        expect(StyleSheet.flatten(controlWrapper.props.style)).toMatchObject({ opacity: 0.45 })
        expect(controlWrapper.props.pointerEvents).toBe('none')

        const slider = controlWrapper.findByType('RNCommunitySlider')
        expect(slider.props.disabled).toBe(true)
        expect(slider.props.value).toBe(0.85)

        const textInput = controlWrapper.findByType('TextInput')
        expect(textInput.props.editable).toBe(false)
        expect(textInput.props.value).toBe('0.85')

        // Verify other active sampler rows also have header switches
        for (const id of [
            SamplerID.TOP_P,
            SamplerID.TOP_K,
            SamplerID.REPETITION_PENALTY,
            SamplerID.PRESENCE_PENALTY,
            SamplerID.FREQUENCY_PENALTY,
            SamplerID.STREAMING,
            SamplerID.REASONING_EFFORT,
        ]) {
            expect(renderer.root.findByProps({ testID: `sampler-toggle-${id}` })).toBeTruthy()
        }

        // Verify checkbox and selector rows also dim & disable when toggled OFF
        const streamingToggle = renderer.root.findByProps({
            testID: `sampler-toggle-${SamplerID.STREAMING}`,
        })
        act(() => {
            streamingToggle.props.onValueChange(false)
        })
        const streamingControl = renderer.root.findByProps({
            testID: `sampler-control-${SamplerID.STREAMING}`,
        })
        expect(StyleSheet.flatten(streamingControl.props.style)).toMatchObject({ opacity: 0.45 })
        expect(streamingControl.props.pointerEvents).toBe('none')

        // Turn temperature back ON and confirm previous value is still active
        act(() => {
            renderer.root
                .findByProps({ testID: `sampler-toggle-${SamplerID.TEMPERATURE}` })
                .props.onValueChange(true)
        })
        expect(Haptics.impactAsync).toHaveBeenCalledTimes(3)
        const stateAfterOn = useSamplerStore.getState().configList[0].data
        expect(stateAfterOn.enabledSamplers?.[SamplerID.TEMPERATURE]).toBe(true)
        expect(stateAfterOn[SamplerID.TEMPERATURE]).toBe(0.85)

        const restoredWrapper = renderer.root.findByProps({
            testID: `sampler-control-${SamplerID.TEMPERATURE}`,
        })
        expect(restoredWrapper.props.pointerEvents).toBe('auto')
        expect(restoredWrapper.findByType('RNCommunitySlider').props.disabled).toBe(false)
        expect(restoredWrapper.findByType('TextInput').props.editable).toBe(true)

        act(() => renderer.unmount())
    })

    test('renders toggles in local mode for min_p and text inputs and respects haptic setting', () => {
        mockAppMode = 'local'
        mockMMKVBooleans.set('settings-haptic-feedback-enabled', false)
        useSamplerStore.setState({
            currentConfigId: 1,
            nextConfigId: 2,
            configList: [{ id: 1, name: 'Default', data: { ...defaultSamplerConfig } }],
        })

        let renderer: any
        act(() => {
            renderer = create(<SamplerManagerScreen />)
        })

        const minPToggle = renderer.root.findByProps({
            testID: `sampler-toggle-${SamplerID.MIN_P}`,
        })
        const grammarToggle = renderer.root.findByProps({
            testID: `sampler-toggle-${SamplerID.GRAMMAR_STRING}`,
        })
        act(() => {
            minPToggle.props.onValueChange(false)
            grammarToggle.props.onValueChange(false)
        })

        expect(Haptics.impactAsync).not.toHaveBeenCalled()
        const grammarControl = renderer.root.findByProps({
            testID: `sampler-control-${SamplerID.GRAMMAR_STRING}`,
        })
        expect(StyleSheet.flatten(grammarControl.props.style)).toMatchObject({ opacity: 0.45 })
        expect(grammarControl.findByType('TextInput').props.editable).toBe(false)

        act(() => renderer.unmount())
    })
})
