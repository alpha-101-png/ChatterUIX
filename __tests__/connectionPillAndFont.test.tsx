import { getDocumentAsync } from 'expo-document-picker'
import * as Font from 'expo-font'
import { useRouter } from 'expo-router'
import React, { act } from 'react'
import { Alert, Platform, StyleSheet } from 'react-native'

import ChatFontSettings from '../components/settings/ChatFontSettings'
import ActiveConnectionPill, {
    STATUS_DOT_ACTIVE,
    STATUS_DOT_INACTIVE,
} from '../components/views/SettingsDrawer/ActiveConnectionPill'
import { AppDirectory } from '../lib/constants/directories'
import { MarkdownStyle } from '../lib/markdown/Markdown'
import { ChatStyle } from '../lib/state/ChatStyle'
import {
    importCustomFont,
    loadSavedCustomFont,
    removeCustomFont,
    useCustomFontRuntime,
} from '../lib/utils/chatFont'
import {
    cleanLocalModelFilename,
    extractRemoteModelName,
    getRemoteConnectionLabel,
    getRemoteConnectionParts,
} from '../lib/utils/connectionDisplay'
import {
    copyFile,
    deleteFile,
    directoryExists,
    fileExists,
    listFiles,
    makeDirectory,
} from '../lib/utils/File'

const mockRouterPush = jest.fn()
const mockSetAppMode = jest.fn()
let mockAppMode: 'local' | 'remote' = 'remote'
let mockActiveConnection: any = undefined
let mockActiveTemplate: any = undefined
let mockLoadedModel: any = undefined
let mockLastModel: any = undefined
const mockMMKVMap = new Map<string, boolean | string>()

jest.mock('expo-router', () => ({
    useRouter: jest.fn(() => ({ push: mockRouterPush })),
}))

jest.mock('expo-document-picker', () => ({
    getDocumentAsync: jest.fn(),
}))

jest.mock('expo-font', () => ({
    loadAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('i18next', () => ({
    t: (key: string, defaultValue?: string) => defaultValue ?? key,
}))

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, defaultValue?: string) => defaultValue ?? key,
    }),
}))

jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: (key: string) => {
            const v = mockMMKVMap.get(key)
            return typeof v === 'boolean' ? v : undefined
        },
        getString: (key: string) => {
            const v = mockMMKVMap.get(key)
            return typeof v === 'string' ? v : undefined
        },
        set: (key: string, value: boolean | string) => mockMMKVMap.set(key, value),
        remove: (key: string) => mockMMKVMap.delete(key),
    },
    createMMKVStorage: () => ({
        getItem: () => null,
        setItem: jest.fn(),
        removeItem: jest.fn(),
    }),
}))

jest.mock('../lib/utils/File', () => ({
    AppDirectory: { Fonts: 'file:///docs/fonts/', Assets: 'file:///docs/appAssets/' },
    copyFile: jest.fn().mockResolvedValue(true),
    deleteFile: jest.fn().mockReturnValue(true),
    directoryExists: jest.fn().mockReturnValue(true),
    fileExists: jest.fn().mockReturnValue(true),
    listFiles: jest.fn().mockReturnValue([]),
    makeDirectory: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../lib/state/Logger', () => ({
    Logger: {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        infoToast: jest.fn(),
        errorToast: jest.fn(),
    },
}))

jest.mock('../lib/state/AppMode', () => ({
    useAppModeStore: (
        selector: (s: { appMode: 'local' | 'remote'; setAppMode: jest.Mock }) => unknown
    ) => selector({ appMode: mockAppMode, setAppMode: mockSetAppMode }),
}))

jest.mock('../lib/hooks/ActiveConnection', () => ({
    useActiveConnection: () => ({
        activeConnection: mockActiveConnection,
        activeTemplate: mockActiveTemplate,
    }),
}))

jest.mock('../lib/engine/Local/LlamaLocal', () => ({
    Llama: {
        useLlamaModelStore: (selector: (s: { model?: unknown }) => unknown) =>
            selector({ model: mockLoadedModel }),
        useLlamaPreferencesStore: (selector: (s: { lastModel?: unknown }) => unknown) =>
            selector({ lastModel: mockLastModel }),
    },
}))

jest.mock('../lib/components/AnimatedComponents', () => ({
    AnimatedPressable: (props: object) =>
        require('react').createElement('AnimatedPressable', props),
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
    }
})

jest.mock('@react-native-vector-icons/ant-design/static', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('AntDesign', props),
}))

jest.mock('../components/buttons/ThemedButton', () => ({
    __esModule: true,
    default: (props: object) => require('react').createElement('ThemedButton', props),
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
        Theme: {
            useTheme: () => ({
                color: themeColor,
                spacing: { s: 4, sm: 6, m: 8, l: 12, xl: 16 },
                borderRadius: { m: 8, l: 12, xl: 16 },
                fontSize: { s: 12, m: 14, l: 16 },
            }),
        },
    }
})

jest.mock('expo-clipboard', () => ({
    setStringAsync: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('expo-image', () => ({
    Image: (props: object) => require('react').createElement('ExpoImage', props),
}))

jest.mock('ratex-react-native', () => ({
    RaTeXView: (props: object) => require('react').createElement('RaTeXView', props),
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    jest.clearAllMocks()
    mockMMKVMap.clear()
    mockAppMode = 'remote'
    mockActiveConnection = undefined
    mockActiveTemplate = undefined
    mockLoadedModel = undefined
    mockLastModel = undefined
    useCustomFontRuntime.setState({
        customFontLoaded: false,
        loadedFontFamily: null,
        fontVersion: 0,
    })
    ChatStyle.useChatStyle.setState({
        textWeight: 'normal',
        fontSize: 'm',
        chatFontPreset: 'default',
        customFontFilename: null,
        customFontDisplayName: null,
        customFontFamily: null,
    })
    jest.mocked(directoryExists).mockReturnValue(true)
    jest.mocked(listFiles).mockReturnValue([])
    jest.mocked(fileExists).mockReturnValue(true)
    jest.mocked(copyFile).mockResolvedValue(true)
    jest.mocked(Font.loadAsync).mockResolvedValue(undefined)
})

describe('connectionDisplay helpers and ActiveConnectionPill', () => {
    test('extracts remote model names across strings, objects, and arrays and cleans local GGUF paths', () => {
        expect(extractRemoteModelName('deepseek-chat')).toBe('deepseek-chat')
        expect(extractRemoteModelName({ id: 'gpt-4o' }, 'id')).toBe('gpt-4o')
        expect(extractRemoteModelName([{ name: 'model-a' }, { name: 'model-b' }], 'name')).toBe(
            'model-a, model-b'
        )

        expect(
            getRemoteConnectionLabel(
                {
                    id: 1,
                    friendlyName: 'OpenRouter',
                    configName: 'OpenAI',
                    model: { id: 'deepseek-chat' },
                    endpoint: '',
                    modelEndpoint: '',
                    prefill: '',
                    firstMessage: '',
                    key: '',
                },
                {
                    version: 1,
                    name: 'OpenAI',
                    model: {
                        useModelContextLength: true,
                        nameParser: 'id',
                        contextSizeParser: '',
                        modelListParser: '',
                    },
                } as any
            )
        ).toBe('OpenRouter • deepseek-chat')

        expect(
            getRemoteConnectionParts(
                {
                    id: 1,
                    friendlyName: 'RomMiUi',
                    configName: 'OpenRouter',
                    model: { id: 'anthropic/claude-3.5-sonnet' },
                    endpoint: '',
                    modelEndpoint: '',
                    prefill: '',
                    firstMessage: '',
                    key: '',
                },
                {
                    version: 1,
                    name: 'OpenRouter',
                    ui: { display: { name: 'OpenRouter' } },
                    model: {
                        useModelContextLength: true,
                        nameParser: 'id',
                        contextSizeParser: '',
                        modelListParser: '',
                    },
                } as any
            )
        ).toEqual({
            providerLabel: 'OpenRouter • RomMiUi',
            modelLabel: 'anthropic/claude-3.5-sonnet',
        })

        expect(
            cleanLocalModelFilename({
                file: '',
                file_path: 'file:///storage/emulated/0/models/Qwen2.5-7B-Q4_K_M.gguf',
                name: 'N/A',
            })
        ).toBe('Qwen2.5-7B-Q4_K_M.gguf')
        expect(
            getRemoteConnectionParts(
                {
                    id: 1,
                    friendlyName: 'RomMiUi',
                    configName: 'OpenRouter',
                    model: { id: 'anthropic/claude-3.5-sonnet' },
                    endpoint: '',
                    modelEndpoint: '',
                    prefill: '',
                    firstMessage: '',
                    key: '',
                },
                {
                    version: 1,
                    name: 'OpenRouter',
                    ui: { display: { name: 'OpenRouter' } },
                    model: {
                        useModelContextLength: true,
                        nameParser: 'id',
                        contextSizeParser: '',
                        modelListParser: '',
                    },
                } as any
            )
        ).toEqual({
            providerLabel: 'OpenRouter • RomMiUi',
            modelLabel: 'anthropic/claude-3.5-sonnet',
        })

        expect(
            cleanLocalModelFilename({
                file: 'folder/My%20Model.gguf',
                file_path: '',
                name: 'My Model',
            })
        ).toBe('My Model.gguf')

        // Strips generic Chat Completions / Text Completions API-type prefix when a profile name exists.
        expect(
            getRemoteConnectionParts(
                {
                    id: 2,
                    friendlyName: 'DeepSeek V3',
                    configName: 'Chat Completions',
                    model: { id: 'deepseek-chat' },
                    endpoint: '',
                    modelEndpoint: '',
                    prefill: '',
                    firstMessage: '',
                    key: '',
                },
                {
                    version: 1,
                    name: 'Chat Completions',
                    model: {
                        useModelContextLength: true,
                        nameParser: 'id',
                        contextSizeParser: '',
                        modelListParser: '',
                    },
                } as any
            )
        ).toEqual({
            providerLabel: 'DeepSeek V3',
            modelLabel: 'deepseek-chat',
        })

        expect(
            getRemoteConnectionParts(
                {
                    id: 3,
                    friendlyName: '',
                    configName: 'Chat Completions',
                    model: 'local-model',
                    endpoint: '',
                    modelEndpoint: '',
                    prefill: '',
                    firstMessage: '',
                    key: '',
                },
                undefined
            )
        ).toEqual({
            providerLabel: 'Chat Completions',
            modelLabel: 'local-model',
        })
    })

    test('ActiveConnectionPill displays two-line active/empty states and routes to connections or models', () => {
        const findStatusDot = (root: any) =>
            root
                .findByType('AnimatedPressable')
                .findAllByType('View')
                .find((node: any) => StyleSheet.flatten(node.props.style)?.borderRadius === 999)

        mockAppMode = 'remote'
        mockActiveConnection = {
            id: 1,
            friendlyName: 'RomMiUi',
            configName: 'OpenRouter',
            model: 'anthropic/claude-3.5-sonnet',
        }
        let renderer: any
        act(() => {
            renderer = create(<ActiveConnectionPill />)
        })

        const pill = renderer.root.findByType('AnimatedPressable')
        const dot = findStatusDot(renderer.root)
        const texts = pill.findAllByType('Text')
        expect(StyleSheet.flatten(pill.props.style).borderRadius).toBe(12)
        expect(StyleSheet.flatten(dot.props.style).backgroundColor).toBe(STATUS_DOT_ACTIVE)
        expect(texts[0].props.children).toBe('OpenRouter • RomMiUi')
        expect(texts[0].props.numberOfLines).toBe(1)
        expect(texts[1].props.children).toBe('anthropic/claude-3.5-sonnet')
        expect(texts[1].props.numberOfLines).toBe(2)
        expect(texts[1].props.ellipsizeMode).toBe('tail')
        pill.props.onPress()
        expect(mockRouterPush).toHaveBeenCalledWith('/connections')

        // Remote unconfigured -> amber dot
        mockActiveConnection = undefined
        act(() => {
            renderer.update(<ActiveConnectionPill />)
        })
        expect(StyleSheet.flatten(findStatusDot(renderer.root).props.style).backgroundColor).toBe(
            STATUS_DOT_INACTIVE
        )
        expect(renderer.root.findAllByType('Text').map((n: any) => n.props.children)).toEqual([
            'Remote API',
            'No Remote Connection',
        ])

        // Local configured -> green dot + Local Model header + cleaned filename -> navigates to /models
        mockAppMode = 'local'
        mockLoadedModel = {
            file: 'dir/sub/Llama-3.2-3B-Q4.gguf',
            file_path: 'file:///docs/models/Llama-3.2-3B-Q4.gguf',
            name: 'Llama 3.2',
        }
        act(() => {
            renderer.update(<ActiveConnectionPill />)
        })
        expect(StyleSheet.flatten(findStatusDot(renderer.root).props.style).backgroundColor).toBe(
            STATUS_DOT_ACTIVE
        )
        expect(renderer.root.findAllByType('Text').map((n: any) => n.props.children)).toEqual([
            'Local Model',
            'Llama-3.2-3B-Q4.gguf',
        ])
        renderer.root.findByType('AnimatedPressable').props.onPress()
        expect(mockRouterPush).toHaveBeenCalledWith('/models')

        // Local empty -> amber dot + No Local Model Selected
        mockLoadedModel = undefined
        mockLastModel = undefined
        act(() => {
            renderer.update(<ActiveConnectionPill />)
        })
        expect(StyleSheet.flatten(findStatusDot(renderer.root).props.style).backgroundColor).toBe(
            STATUS_DOT_INACTIVE
        )
        expect(renderer.root.findAllByType('Text').map((n: any) => n.props.children)).toEqual([
            'Local Model',
            'No Local Model Selected',
        ])

        expect(useRouter).toHaveBeenCalled()
        act(() => renderer.unmount())
    })
})

describe('Chat Font presets, custom font import/startup, and Markdown styling', () => {
    test('imports a .ttf font file with unique filename/family, activates custom preset, replaces cleanly, and supports removal', async () => {
        jest.mocked(getDocumentAsync).mockResolvedValueOnce({
            canceled: false,
            assets: [
                {
                    name: 'Lora-Regular.ttf',
                    uri: 'file:///cache/Lora-Regular.ttf',
                    mimeType: 'application/octet-stream',
                    lastModified: 1,
                },
            ],
        })

        const ok = await importCustomFont()
        expect(ok).toBe(true)
        expect(getDocumentAsync).toHaveBeenCalledWith({
            copyToCacheDirectory: true,
            type: '*/*',
        })
        expect(makeDirectory).toHaveBeenCalledWith(AppDirectory.Fonts)

        const firstFilename = ChatStyle.useChatStyle.getState().customFontFilename
        const firstFamily = ChatStyle.useChatStyle.getState().customFontFamily
        expect(firstFilename).toMatch(/^custom-font-\d+\.ttf$/)
        expect(firstFamily).toMatch(/^ChatterUIXFont_\d+$/)
        expect(copyFile).toHaveBeenCalledWith({
            from: 'file:///cache/Lora-Regular.ttf',
            to: `${AppDirectory.Fonts}${firstFilename}`,
        })
        expect(Font.loadAsync).toHaveBeenCalledWith({
            [firstFamily!]: `${AppDirectory.Fonts}${firstFilename}`,
        })
        expect(ChatStyle.useChatStyle.getState().chatFontPreset).toBe('custom')
        expect(ChatStyle.useChatStyle.getState().customFontDisplayName).toBe('Lora-Regular.ttf')
        expect(useCustomFontRuntime.getState().customFontLoaded).toBe(true)
        expect(useCustomFontRuntime.getState().fontVersion).toBe(1)

        // Importing a replacement font uses a brand-new family key and deletes the older font file
        jest.mocked(listFiles).mockReturnValueOnce([firstFilename!])
        jest.mocked(getDocumentAsync).mockResolvedValueOnce({
            canceled: false,
            assets: [
                {
                    name: 'Story-Display.OTF',
                    uri: 'file:///cache/Story-Display.otf',
                    mimeType: 'application/octet-stream',
                    lastModified: 2,
                },
            ],
        })
        expect(await importCustomFont()).toBe(true)
        const secondFilename = ChatStyle.useChatStyle.getState().customFontFilename
        const secondFamily = ChatStyle.useChatStyle.getState().customFontFamily
        expect(secondFilename).toMatch(/^custom-font-\d+\.otf$/)
        expect(secondFilename).not.toBe(firstFilename)
        expect(secondFamily).not.toBe(firstFamily)
        expect(deleteFile).toHaveBeenCalledWith(`${AppDirectory.Fonts}${firstFilename}`)
        expect(useCustomFontRuntime.getState().fontVersion).toBe(2)

        removeCustomFont()
        expect(deleteFile).toHaveBeenCalledWith(`${AppDirectory.Fonts}${secondFilename}`)
        expect(ChatStyle.useChatStyle.getState().chatFontPreset).toBe('default')
        expect(ChatStyle.useChatStyle.getState().customFontFilename).toBeNull()
        expect(ChatStyle.useChatStyle.getState().customFontFamily).toBeNull()
        expect(useCustomFontRuntime.getState().customFontLoaded).toBe(false)
    })

    test('importCustomFont alerts on unsupported file extensions and surfaces load failures', async () => {
        const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {})

        jest.mocked(getDocumentAsync).mockResolvedValueOnce({
            canceled: false,
            assets: [
                {
                    name: 'readme.pdf',
                    uri: 'file:///cache/readme.pdf',
                    mimeType: 'application/pdf',
                    lastModified: 1,
                },
            ],
        })
        expect(await importCustomFont()).toBe(false)
        expect(alertSpy).toHaveBeenCalledWith(
            expect.any(String),
            expect.stringMatching(/\.ttf|\.otf/i)
        )
        expect(copyFile).not.toHaveBeenCalled()

        alertSpy.mockClear()
        jest.mocked(getDocumentAsync).mockResolvedValueOnce({
            canceled: false,
            assets: [
                {
                    name: 'Corrupt.ttf',
                    uri: 'file:///cache/Corrupt.ttf',
                    mimeType: 'application/octet-stream',
                    lastModified: 1,
                },
            ],
        })
        jest.mocked(Font.loadAsync).mockRejectedValueOnce(new Error('Invalid SFNT table'))
        expect(await importCustomFont()).toBe(false)
        expect(alertSpy).toHaveBeenCalledWith('Font Import Failed', 'Invalid SFNT table')

        alertSpy.mockRestore()
    })

    test('loadSavedCustomFont loads saved font on startup under saved customFontFamily and increments fontVersion', async () => {
        ChatStyle.useChatStyle.setState({
            chatFontPreset: 'custom',
            customFontFilename: 'custom-font-1700000000000.otf',
            customFontDisplayName: 'Story.otf',
            customFontFamily: 'ChatterUIXFont_1700000000000',
        })
        jest.mocked(fileExists).mockReturnValueOnce(true)
        expect(await loadSavedCustomFont({ onlyIfActive: true })).toBe(true)
        expect(Font.loadAsync).toHaveBeenCalledWith({
            ChatterUIXFont_1700000000000: `${AppDirectory.Fonts}custom-font-1700000000000.otf`,
        })
        expect(useCustomFontRuntime.getState().customFontLoaded).toBe(true)
        expect(useCustomFontRuntime.getState().fontVersion).toBe(1)

        // Missing on disk -> graceful fallback to 'default'
        jest.mocked(fileExists).mockReturnValueOnce(false)
        expect(await loadSavedCustomFont({ onlyIfActive: true })).toBe(false)
        expect(ChatStyle.useChatStyle.getState().chatFontPreset).toBe('default')
        expect(ChatStyle.useChatStyle.getState().customFontFilename).toBeNull()
        expect(ChatStyle.useChatStyle.getState().customFontFamily).toBeNull()
        expect(useCustomFontRuntime.getState().customFontLoaded).toBe(false)
    })

    test('MarkdownStyle applies active chat font to prose/headings/emphasis while keeping code monospace', () => {
        ChatStyle.useChatStyle.setState({
            chatFontPreset: 'serif',
        })
        let capturedStyle: any
        const Probe = () => {
            capturedStyle = MarkdownStyle.useMarkdownStyle()
            return null
        }

        let renderer: any
        act(() => {
            renderer = create(<Probe />)
        })

        const expectedSerif = Platform.OS === 'ios' ? 'Georgia' : 'serif'
        const expectedCodeMono = Platform.OS === 'ios' ? 'Courier' : 'monospace'
        expect(StyleSheet.flatten(capturedStyle.paragraph).fontFamily).toBe(expectedSerif)
        expect(StyleSheet.flatten(capturedStyle.heading1).fontFamily).toBe(expectedSerif)
        expect(StyleSheet.flatten(capturedStyle.strong).fontFamily).toBe(expectedSerif)
        expect(StyleSheet.flatten(capturedStyle.em).fontFamily).toBe(expectedSerif)
        expect(StyleSheet.flatten(capturedStyle.code_inline).fontFamily).toBe(expectedCodeMono)
        expect(StyleSheet.flatten(capturedStyle.code_block).fontFamily).toBe(expectedCodeMono)
        expect(StyleSheet.flatten(capturedStyle.fence).fontFamily).toBe(expectedCodeMono)

        // Activate loaded custom font with dynamic family key
        act(() => {
            useCustomFontRuntime.setState({
                customFontLoaded: true,
                loadedFontFamily: 'ChatterUIXFont_1700000000001',
                fontVersion: 1,
            })
            ChatStyle.useChatStyle.setState({
                chatFontPreset: 'custom',
                customFontFilename: 'custom-font-1700000000001.ttf',
                customFontFamily: 'ChatterUIXFont_1700000000001',
            })
        })
        expect(StyleSheet.flatten(capturedStyle.paragraph).fontFamily).toBe(
            'ChatterUIXFont_1700000000001'
        )
        expect(StyleSheet.flatten(capturedStyle.code_inline).fontFamily).toBe(expectedCodeMono)

        act(() => renderer.unmount())
    })

    test('ChatFontSettings renders presets, custom filename with Remove button, and live preview in active font', () => {
        ChatStyle.useChatStyle.setState({
            chatFontPreset: 'mono',
            customFontFilename: 'custom-chat-font.ttf',
            customFontDisplayName: 'JetBrainsMono.ttf',
        })

        let renderer: any
        act(() => {
            renderer = create(<ChatFontSettings />)
        })

        const textNodes = renderer.root.findAllByType('Text').map((n: any) => n.props.children)
        expect(textNodes).toContain('Default')
        expect(textNodes).toContain('Modern Sans')
        expect(textNodes).toContain('Storybook Serif')
        expect(textNodes).toContain('Compact Mono')
        expect(textNodes).toContain('Custom Font')
        expect(textNodes).toContain('JetBrainsMono.ttf')

        const buttons = renderer.root.findAllByType('ThemedButton')
        expect(buttons.some((b: any) => b.props.label === 'Import Font File (.ttf / .otf)')).toBe(
            true
        )
        const removeButton = buttons.find((b: any) => b.props.label === 'Remove')
        expect(removeButton).toBeDefined()

        const expectedMono = Platform.OS === 'ios' ? 'Menlo' : 'monospace'
        const sampleNode = renderer.root.findByProps({
            children: '“Every word carries its own rhythm—even across late-night stories.”',
        })
        expect(StyleSheet.flatten(sampleNode.props.style).fontFamily).toBe(expectedMono)

        act(() => renderer.unmount())
    })

    test('mounted components re-render reactively once startup custom font finishes loading', async () => {
        ChatStyle.useChatStyle.setState({
            chatFontPreset: 'custom',
            customFontFilename: 'custom-font-1700000000099.ttf',
            customFontDisplayName: 'Lora.ttf',
            customFontFamily: 'ChatterUIXFont_1700000000099',
        })

        let capturedStyle: any
        const Probe = () => {
            capturedStyle = MarkdownStyle.useMarkdownStyle()
            return null
        }

        let renderer: any
        act(() => {
            renderer = create(<Probe />)
        })

        expect(StyleSheet.flatten(capturedStyle.paragraph).fontFamily).toBeUndefined()

        await act(async () => {
            await loadSavedCustomFont({ onlyIfActive: true })
        })

        expect(StyleSheet.flatten(capturedStyle.paragraph).fontFamily).toBe(
            'ChatterUIXFont_1700000000099'
        )

        act(() => renderer.unmount())
    })
})
