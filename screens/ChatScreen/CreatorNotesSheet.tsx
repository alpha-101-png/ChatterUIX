import React, { type ReactNode, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
    Linking,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native'
import Markdown, { MarkdownIt, renderRules as defaultRenderRules } from 'react-native-markdown-display'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import ThemedIcon from '@components/icons/ThemedIcon'
import FadeBackrop from '@components/views/FadeBackdrop'
import { Characters } from '@lib/state/characters'
import { getCardCatchlightStyle, getSurfaceHairlineColor, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

/**
 * Normalizes line breaks and excess blank lines for clean reading without mutating stored card data.
 */
export const normalizeCreatorNotes = (raw: string): string => {
    return raw
        .replace(/\r\n?/g, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')
        .trim()
}

export const isSafeCreatorNoteUrl = (url: string): boolean => {
    return /^https?:\/\//i.test(url.trim())
}

// Dedicated reader-only Markdown instance: no roleplay double-quote coloring or LaTeX plugin.
const creatorNotesMarkdown = MarkdownIt({
    typographer: false,
    linkify: true,
    breaks: true,
})

const SELECTABLE_RULE_KEYS = [
    'text',
    'strong',
    'em',
    's',
    'code_inline',
    'code_block',
    'link',
    'span',
] as const

const makeSelectableRule = (rule?: (...props: any[]) => ReactNode) => {
    if (!rule) return rule
    return (...props: any[]) => {
        const element = rule(...props)
        if (!React.isValidElement(element) || element.type !== Text) {
            return element
        }
        return React.cloneElement(element as React.ReactElement<{ selectable?: boolean }>, {
            selectable: true,
        })
    }
}

const createCreatorNotesRenderRules = (): Record<string, (...props: any[]) => ReactNode> => {
    const rules: Record<string, (...props: any[]) => ReactNode> = {}
    for (const key of SELECTABLE_RULE_KEYS) {
        const wrapped = makeSelectableRule(
            defaultRenderRules?.[key] as ((...props: any[]) => ReactNode) | undefined
        )
        if (wrapped) rules[key] = wrapped
    }
    return {
        ...rules,
        textgroup: (node: any, children: any, _parent: any, mdStyles: any) => (
            <Text key={node.key} selectable style={mdStyles.textgroup}>
                {children}
            </Text>
        ),
        inline: (node: any, children: any, _parent: any, mdStyles: any) => (
            <Text key={node.key} selectable style={mdStyles.inline}>
                {children}
            </Text>
        ),
        fence: (node: any, _children: any, _parent: any, mdStyles: any, inheritedStyles = {}) => {
            const content =
                typeof node.content === 'string' && node.content.endsWith('\n')
                    ? node.content.slice(0, -1)
                    : node.content
            return (
                <Text key={node.key} selectable style={[inheritedStyles, mdStyles.fence]}>
                    {content}
                </Text>
            )
        },
    }
}

const creatorNotesRenderRules = createCreatorNotesRenderRules()

export type CreatorNotesSheetProps = {
    visible: boolean
    onClose: () => void
}

const CreatorNotesSheet: React.FC<CreatorNotesSheetProps> = ({ visible, onClose }) => {
    const { t } = useTranslation()
    const { color, borderRadius, fontSize, spacing } = Theme.useTheme()
    const insets = useSafeAreaInsets()
    const { height: windowHeight } = useWindowDimensions()
    const hairline = getSurfaceHairlineColor(color)
    const catchlight = getCardCatchlightStyle(color)
    const chatFontFamily = useChatFontFamily()
    const fontStyle = chatFontFamily ? { fontFamily: chatFontFamily } : undefined

    const { characterName, creatorNotes } = Characters.useCharacterState(
        useShallow((state) => ({
            characterName: state.card?.name ?? '',
            creatorNotes: state.card?.creator_notes ?? '',
        }))
    )

    const normalizedNotes = useMemo(() => normalizeCreatorNotes(creatorNotes), [creatorNotes])

    const bodyFontSize = fontSize.m
    const bodyLineHeight = Math.round(bodyFontSize * 1.5)
    const monoFontFamily = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' })

    const markdownStyles = useMemo(
        () =>
            StyleSheet.create({
                body: {
                    color: color.text._200,
                    fontSize: bodyFontSize,
                    lineHeight: bodyLineHeight,
                    ...fontStyle,
                },
                paragraph: {
                    marginTop: 0,
                    marginBottom: spacing.m,
                    color: color.text._200,
                    fontSize: bodyFontSize,
                    lineHeight: bodyLineHeight,
                    ...fontStyle,
                },
                textgroup: {
                    color: color.text._200,
                    fontSize: bodyFontSize,
                    lineHeight: bodyLineHeight,
                    ...fontStyle,
                },
                inline: {
                    color: color.text._200,
                    fontSize: bodyFontSize,
                    lineHeight: bodyLineHeight,
                    ...fontStyle,
                },
                text: {
                    color: color.text._200,
                    ...fontStyle,
                },
                heading1: {
                    color: color.text._100,
                    fontSize: Math.round(bodyFontSize * 1.45),
                    fontWeight: '700',
                    marginTop: spacing.s,
                    marginBottom: spacing.m,
                    ...fontStyle,
                },
                heading2: {
                    color: color.text._100,
                    fontSize: Math.round(bodyFontSize * 1.3),
                    fontWeight: '700',
                    marginTop: spacing.s,
                    marginBottom: spacing.s,
                    ...fontStyle,
                },
                heading3: {
                    color: color.text._100,
                    fontSize: Math.round(bodyFontSize * 1.15),
                    fontWeight: '600',
                    marginTop: spacing.s,
                    marginBottom: spacing.s,
                    ...fontStyle,
                },
                heading4: {
                    color: color.text._100,
                    fontSize: bodyFontSize,
                    fontWeight: '600',
                    marginTop: spacing.s,
                    marginBottom: spacing.s,
                    ...fontStyle,
                },
                heading5: {
                    color: color.text._200,
                    fontSize: bodyFontSize,
                    fontWeight: '600',
                    ...fontStyle,
                },
                heading6: {
                    color: color.text._300,
                    fontSize: fontSize.s,
                    fontWeight: '600',
                    ...fontStyle,
                },
                strong: {
                    fontWeight: '700',
                    color: color.text._100,
                    ...fontStyle,
                },
                em: {
                    fontStyle: 'italic',
                    color: color.text._200,
                    ...fontStyle,
                },
                s: {
                    textDecorationLine: 'line-through',
                    color: color.text._400,
                    ...fontStyle,
                },
                link: {
                    color: color.primary._500,
                    textDecorationLine: 'underline',
                    ...fontStyle,
                },
                blockquote: {
                    backgroundColor: withAlpha(color.neutral._300, 0.4),
                    borderLeftColor: color.primary._500,
                    borderLeftWidth: 3,
                    paddingHorizontal: spacing.m,
                    paddingVertical: spacing.s,
                    marginBottom: spacing.m,
                    borderRadius: 6,
                },
                bullet_list_icon: {
                    color: color.text._400,
                    marginLeft: spacing.s,
                    marginRight: spacing.m,
                    ...fontStyle,
                },
                ordered_list_icon: {
                    color: color.text._400,
                    marginLeft: spacing.s,
                    marginRight: spacing.m,
                    ...fontStyle,
                },
                bullet_list_content: { flex: 1 },
                ordered_list_content: { flex: 1 },
                code_inline: {
                    color: color.chat.markdown.inlineCode.text,
                    backgroundColor: color.chat.markdown.inlineCode.background,
                    fontFamily: monoFontFamily,
                    paddingHorizontal: 4,
                    borderRadius: 4,
                },
                code_block: {
                    color: color.chat.markdown.codeBlock.text,
                    backgroundColor: color.chat.markdown.codeBlock.background,
                    borderColor: hairline,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderRadius: borderRadius.m,
                    padding: spacing.m,
                    fontFamily: monoFontFamily,
                },
                fence: {
                    color: color.chat.markdown.codeBlock.text,
                    backgroundColor: color.chat.markdown.codeBlock.background,
                    borderColor: hairline,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderRadius: borderRadius.m,
                    padding: spacing.m,
                    marginBottom: spacing.m,
                    fontFamily: monoFontFamily,
                },
                hr: {
                    backgroundColor: hairline,
                    height: 1,
                    marginVertical: spacing.m,
                },
                table: {
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: color.chat.markdown.table.border,
                    borderRadius: borderRadius.m,
                    marginBottom: spacing.m,
                    overflow: 'hidden',
                },
                thead: { backgroundColor: color.chat.markdown.table.headerBackground },
                tbody: { backgroundColor: color.chat.markdown.table.background },
                tr: {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderColor: color.chat.markdown.table.border,
                    flexDirection: 'row',
                },
                th: { flex: 1, padding: 8, color: color.text._100, ...fontStyle },
                td: { flex: 1, padding: 8, color: color.text._200, ...fontStyle },
            }),
        [color, borderRadius, fontSize, spacing, bodyFontSize, bodyLineHeight, fontStyle, hairline, monoFontFamily]
    )

    const handleLinkPress = (url: string): boolean => {
        if (isSafeCreatorNoteUrl(url)) {
            void Linking.openURL(url).catch(() => {})
        }
        return false
    }

    const handleClose = () => {
        triggerSelectionHaptic()
        onClose()
    }

    const minSheetHeight = Math.round(windowHeight * 0.32)
    const maxSheetHeight = Math.round(windowHeight * 0.55)

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={onClose}>
            <FadeBackrop handleOverlayClick={onClose} />
            <View pointerEvents="box-none" style={styles.overlay}>
                <View
                    style={[
                        styles.sheet,
                        {
                            backgroundColor: color.neutral._200,
                            borderTopLeftRadius: borderRadius.xl,
                            borderTopRightRadius: borderRadius.xl,
                            borderTopWidth: 1,
                            borderTopColor: catchlight.borderTopColor ?? hairline,
                            borderLeftWidth: StyleSheet.hairlineWidth,
                            borderRightWidth: StyleSheet.hairlineWidth,
                            borderColor: hairline,
                            minHeight: minSheetHeight,
                            maxHeight: maxSheetHeight,
                            paddingBottom: Math.max(insets.bottom, spacing.l),
                        },
                    ]}>
                    <View style={styles.handleWrapper}>
                        <View
                            style={[
                                styles.handle,
                                { backgroundColor: withAlpha(color.text._400, 0.35) },
                            ]}
                        />
                    </View>

                    <View
                        style={[
                            styles.header,
                            {
                                paddingHorizontal: spacing.xl,
                                paddingBottom: spacing.m,
                                borderBottomColor: hairline,
                            },
                        ]}>
                        <View style={styles.headerText}>
                            <Text
                                style={[
                                    styles.title,
                                    { color: color.text._100, fontSize: fontSize.l },
                                    fontStyle,
                                ]}>
                                {t('chat.creatorNotes.title', 'Creator Notes')}
                            </Text>
                            {!!characterName.trim() && (
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.subtitle,
                                        { color: color.text._400, fontSize: fontSize.s },
                                        fontStyle,
                                    ]}>
                                    {characterName.trim()}
                                </Text>
                            )}
                        </View>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={t('common.actions.close')}
                            onPress={handleClose}
                            style={[
                                styles.closeButton,
                                {
                                    backgroundColor: withAlpha(color.neutral._300, 0.65),
                                    borderColor: hairline,
                                },
                            ]}>
                            <ThemedIcon iconName="close" size={15} color={color.text._200} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        showsVerticalScrollIndicator
                        style={styles.scroll}
                        contentContainerStyle={[
                            styles.scrollContent,
                            {
                                paddingHorizontal: spacing.xl,
                                paddingTop: spacing.m,
                                paddingBottom: spacing.xl,
                            },
                            !normalizedNotes && styles.emptyScrollContent,
                        ]}>
                        {normalizedNotes ? (
                            <Markdown
                                markdownit={creatorNotesMarkdown}
                                rules={creatorNotesRenderRules}
                                style={markdownStyles}
                                onLinkPress={handleLinkPress}>
                                {normalizedNotes}
                            </Markdown>
                        ) : (
                            <View style={styles.emptyState}>
                                <ThemedIcon
                                    iconName="file-text"
                                    size={26}
                                    color={color.text._500}
                                />
                                <Text
                                    selectable
                                    style={[
                                        styles.emptyText,
                                        { color: color.text._400, fontSize: fontSize.m },
                                        fontStyle,
                                    ]}>
                                    {t(
                                        'chat.creatorNotes.empty',
                                        'No creator notes for this character.'
                                    )}
                                </Text>
                            </View>
                        )}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    )
}

export default CreatorNotesSheet

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    sheet: {
        width: '100%',
        overflow: 'hidden',
    },
    handleWrapper: {
        alignItems: 'center',
        paddingTop: 10,
        paddingBottom: 6,
    },
    handle: {
        width: 36,
        height: 4,
        borderRadius: 2,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    headerText: {
        flex: 1,
        minWidth: 0,
        rowGap: 2,
    },
    title: {
        fontWeight: '600',
    },
    subtitle: {
        fontWeight: '400',
    },
    closeButton: {
        width: 30,
        height: 30,
        borderRadius: 15,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    scroll: {
        flexGrow: 0,
        flexShrink: 1,
    },
    scrollContent: {
        flexGrow: 0,
    },
    emptyScrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        rowGap: 10,
        paddingVertical: 24,
    },
    emptyText: {
        textAlign: 'center',
        lineHeight: 22,
    },
})
