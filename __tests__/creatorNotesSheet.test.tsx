import * as Haptics from 'expo-haptics'
import React, { act } from 'react'
import { Linking, ScrollView, Text } from 'react-native'

import { getSystemPrompt } from '../lib/engine/API/ContextBuilder'
import ChatHeaderTitle from '../screens/ChatScreen/ChatHeaderTitle'
import CreatorNotesSheet, {
    isSafeCreatorNoteUrl,
    normalizeCreatorNotes,
} from '../screens/ChatScreen/CreatorNotesSheet'

let mockCharacterState: { card: any } = {
    card: {
        id: 7,
        name: 'Lyra the Archivist of the Silver Spire',
        description: 'SECRET_DESCRIPTION_TEXT',
        personality: 'SECRET_PERSONALITY_TEXT',
        scenario: 'SECRET_SCENARIO_TEXT',
        creator_notes: '\n\n\nHello **world**!<br/>Credit: https://example.com\n\n\n\n"Quoted credits"',
    },
}

jest.mock('expo-haptics', () => ({
    ImpactFeedbackStyle: { Light: 'light' },
    selectionAsync: jest.fn().mockResolvedValue(undefined),
    impactAsync: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('../lib/storage/MMKV', () => ({
    mmkv: { getBoolean: () => true, getString: () => undefined, set: jest.fn(), remove: jest.fn() },
    createMMKVStorage: () => ({ getItem: () => null, setItem: jest.fn(), removeItem: jest.fn() }),
}))
jest.mock('../lib/utils/File', () => ({ readBase64Async: jest.fn() }))
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown> | string) => {
            if (typeof opts === 'string') return opts
            if (opts?.defaultValue && typeof opts.defaultValue === 'string') {
                return opts.defaultValue.replaceAll('{{name}}', String(opts.name ?? ''))
            }
            if (key === 'common.actions.close') return 'Close'
            return key
        },
    }),
}))
jest.mock('i18next', () => ({ t: (key: string) => key }))
jest.mock('../lib/state/characters', () => ({
    Characters: {
        useCharacterState: (selector: (s: typeof mockCharacterState) => unknown) =>
            selector(mockCharacterState),
    },
}))
jest.mock('../lib/state/Macros', () => ({
    getActiveMacros: () => ({ char: 'Lyra', user: 'Alex' }),
    replaceMacros: (text: string) => text,
}))
jest.mock('../lib/state/AppMode', () => ({
    useAppModeStore: { getState: () => ({ appMode: 'remote' }) },
}))
jest.mock('../lib/state/Instructs', () => ({
    defaultSystemPromptFormat:
        '{{system_prefix}}{{system_prompt}}\n{{character_desc}}\n{{personality}}\n{{scenario}}\n{{user_desc}}{{system_suffix}}',
}))
jest.mock('../lib/state/Logger', () => ({
    Logger: { info: jest.fn(), warn: jest.fn(), warnToast: jest.fn(), errorToast: jest.fn() },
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
    useChatFontFamily: () => 'CustomReaderFont',
}))
jest.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }),
}))
jest.mock('../components/views/FadeBackdrop', () => (props: any) =>
    require('react').createElement('FadeBackdrop', props)
)
jest.mock('../components/icons/ThemedIcon', () => (props: any) =>
    require('react').createElement('ThemedIcon', props)
)

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeEach(() => {
    jest.clearAllMocks()
    mockCharacterState = {
        card: {
            id: 7,
            name: 'Lyra the Archivist of the Silver Spire',
            description: 'SECRET_DESCRIPTION_TEXT',
            personality: 'SECRET_PERSONALITY_TEXT',
            scenario: 'SECRET_SCENARIO_TEXT',
            creator_notes:
                '\n\n\nHello **world**!<br/>Credit: https://example.com\n\n\n\n"Quoted credits"',
        },
    }
})

describe('ChatHeaderTitle', () => {
    test('renders truncated character name, shows file-text icon only when notes exist, and triggers haptic on press', async () => {
        const onPress = jest.fn()
        let renderer: ReturnType<typeof create> | undefined
        try {
            await act(async () => {
                renderer = create(<ChatHeaderTitle onPress={onPress} />)
            })

            const nameText = renderer!.root.findByType(Text)
            expect(nameText.props.numberOfLines).toBe(1)
            expect(nameText.props.ellipsizeMode).toBe('tail')
            expect(nameText.props.children).toBe('Lyra the Archivist of the Silver Spire')
            expect(nameText.props.style).toEqual(
                expect.arrayContaining([expect.objectContaining({ fontFamily: 'CustomReaderFont' })])
            )
            expect(renderer!.root.findAllByProps({ iconName: 'file-text' }).length).toBeGreaterThan(0)

            const pill = renderer!.root.findByProps({
                accessibilityLabel: 'View creator notes for Lyra the Archivist of the Silver Spire',
            })
            await act(async () => {
                pill.props.onPress()
            })
            expect(Haptics.impactAsync).toHaveBeenCalledTimes(1)
            expect(onPress).toHaveBeenCalledTimes(1)

            // Hide indicator when creator_notes is blank/whitespace.
            mockCharacterState = {
                card: { ...mockCharacterState.card, creator_notes: '   \n\t  ' },
            }
            await act(async () => {
                renderer!.update(<ChatHeaderTitle onPress={onPress} />)
            })
            expect(renderer!.root.findAllByProps({ iconName: 'file-text' })).toHaveLength(0)
        } finally {
            if (renderer) {
                await act(async () => renderer!.unmount())
            }
        }
    })
})

describe('CreatorNotesSheet', () => {
    test('normalizes line breaks and restricts clickable URLs to http/https', () => {
        expect(normalizeCreatorNotes('\n\r\nLine 1<br>Line 2<br />\n\n\n\nLine 3\n\n')).toBe(
            'Line 1\nLine 2\n\nLine 3'
        )
        expect(isSafeCreatorNoteUrl('https://example.com')).toBe(true)
        expect(isSafeCreatorNoteUrl('http://example.com/a')).toBe(true)
        expect(isSafeCreatorNoteUrl('javascript:alert(1)')).toBe(false)
        expect(isSafeCreatorNoteUrl('file:///etc/passwd')).toBe(false)
    })

    test('renders half-screen scrollable Creator Notes only, with selectable markdown, safe links, and empty state', async () => {
        const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true)
        const onClose = jest.fn()
        let renderer: ReturnType<typeof create> | undefined
        try {
            await act(async () => {
                renderer = create(<CreatorNotesSheet visible onClose={onClose} />)
            })

            const scrollView = renderer!.root.findByType(ScrollView)
            expect(scrollView.props.showsVerticalScrollIndicator).toBe(true)

            const markdown = renderer!.root.find(
                (node: any) =>
                    typeof node.props?.onLinkPress === 'function' &&
                    Boolean(node.props?.markdownit)
            )
            expect(markdown.props.children).toBe(
                'Hello **world**!\nCredit: https://example.com\n\n"Quoted credits"'
            )
            expect(markdown.props.style.body.fontFamily).toBe('CustomReaderFont')
            expect(markdown.props.style.paragraph.lineHeight).toBeGreaterThanOrEqual(20)

            // Verify no other character fields leak into the sheet.
            const serialized = JSON.stringify(renderer!.toJSON())
            expect(serialized).not.toContain('SECRET_DESCRIPTION_TEXT')
            expect(serialized).not.toContain('SECRET_PERSONALITY_TEXT')
            expect(serialized).not.toContain('SECRET_SCENARIO_TEXT')

            // Selectable text is present on rendered markdown text nodes.
            const selectableTexts = renderer!
                .root.findAllByType(Text)
                .filter((node: any) => node.props.selectable === true)
            expect(selectableTexts.length).toBeGreaterThan(0)

            // Safe http(s) links open via Linking.openURL; unsafe schemes are ignored.
            expect(markdown.props.onLinkPress('https://example.com')).toBe(false)
            expect(openUrlSpy).toHaveBeenCalledWith('https://example.com')
            openUrlSpy.mockClear()
            expect(markdown.props.onLinkPress('javascript:alert(1)')).toBe(false)
            expect(openUrlSpy).not.toHaveBeenCalled()

            // Empty creator notes displays clean centered empty state.
            mockCharacterState = { card: { ...mockCharacterState.card, creator_notes: '  \n  ' } }
            await act(async () => {
                renderer!.update(<CreatorNotesSheet visible onClose={onClose} />)
            })
            expect(
                renderer!.root.findByProps({ children: 'No creator notes for this character.' })
            ).toBeDefined()

            // Close button triggers haptic and onClose.
            const closeBtn = renderer!.root.findByProps({ accessibilityLabel: 'Close' })
            await act(async () => {
                closeBtn.props.onPress()
            })
            expect(onClose).toHaveBeenCalledTimes(1)
        } finally {
            openUrlSpy.mockRestore()
            if (renderer) {
                await act(async () => renderer!.unmount())
            }
        }
    })

    test('getSystemPrompt excludes creator_notes completely', () => {
        const result = getSystemPrompt({
            instruct: {
                system_prompt_format:
                    '{{system_prompt}}\n{{character_desc}}\n{{personality}}\n{{scenario}}\n{{user_desc}}',
                system_prompt: 'System base',
                system_prefix: '',
                system_suffix: '',
                personality: true,
                scenario: true,
            } as any,
            character: {
                id: 7,
                name: 'Lyra',
                description: 'CharDesc',
                personality: 'CharPers',
                scenario: 'CharScen',
                creator_notes: 'NEVER_INJECT_CREATOR_NOTES_12345',
            } as any,
            user: { id: 1, name: 'Alex', description: 'UserDesc' } as any,
            characterCounts: {
                otherParticipantName: 'Alex',
                descriptionTokens: 1,
                personalityTokens: 1,
                scenarioTokens: 1,
                exampleTokens: 0,
            },
            userCounts: {
                otherParticipantName: 'Lyra',
                descriptionTokens: 1,
                personalityTokens: 0,
                scenarioTokens: 0,
                exampleTokens: 0,
            },
            instructCache: {
                characterName: 'Lyra',
                userName: 'Alex',
                system_prompt_length: 1,
                system_prefix_length: 0,
                system_suffix_length: 0,
                input_prefix_length: 0,
                input_suffix_length: 0,
                output_prefix_length: 0,
                last_output_prefix_length: 0,
                output_suffix_length: 0,
                user_alignment_message_length: 0,
            },
        })
        expect(result.systemPrompt).not.toContain('NEVER_INJECT_CREATOR_NOTES_12345')
        expect(result.systemPrompt).toContain('CharDesc')
    })
})
