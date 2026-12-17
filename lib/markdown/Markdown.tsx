import { setStringAsync } from 'expo-clipboard'
import { Image } from 'expo-image'
import { t } from 'i18next'
import { RaTeXView } from 'ratex-react-native'
import React, { ReactNode, useCallback, useMemo, useState } from 'react'
import { Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { MarkdownIt, renderRules as defaultRenderRules } from 'react-native-markdown-display'

import IconButton from '@components/buttons/IconButton'
import { ChatStyle } from '@lib/state/ChatStyle'
import { Logger } from '@lib/state/Logger'
import { withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'

import latexPlugin from './MarkdownLatexPlugin'
import doubleQuotePlugin from './MarkdownQuotePlugin'

const getDeepASTDirection = (astNode: any): 'ltr' | 'rtl' | 'neutral' => {
    if (!astNode) return 'neutral'

    // Explicitly flag softbreaks or hardbreaks as neutral
    if (
        astNode.type === 'softbreak' ||
        astNode.type === 'hardbreak' ||
        astNode.type === 'double_quote'
    ) {
        return 'neutral'
    }

    if (astNode.type === 'text' && typeof astNode.content === 'string') {
        // If it's pure whitespace/newlines, it's neutral
        if (!astNode.content.trim()) return 'neutral'

        const rtlRegex = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/
        return rtlRegex.test(astNode.content) ? 'rtl' : 'ltr'
    }

    if (Array.isArray(astNode.children)) {
        for (const childNode of astNode.children) {
            const dir = getDeepASTDirection(childNode)
            if (dir !== 'neutral') return dir // Return the first concrete direction found
        }
    }

    return 'neutral'
}

const ImageAdapter = ({
    node,
    children,
    parent,
    styles,
    allowedImageHandlers,
    defaultImageHandler,
}: {
    node: any
    children: any
    parent: any
    styles: any
    allowedImageHandlers: any
    defaultImageHandler: any
}) => {
    const [imageData, setImageData] = useState({ height: 0, aspectRatio: 1 })
    const { src, alt } = node.attributes

    const { width } = useWindowDimensions()
    // we check that the source starts with at least one of the elements in allowedImageHandlers
    const show =
        allowedImageHandlers.filter((value: string) => {
            return src.toLowerCase().startsWith(value.toLowerCase())
        }).length > 0

    if (show === false && defaultImageHandler === null) {
        return null
    }

    const imageProps: any = {
        indicator: true,
        style: styles._VIEW_SAFE_image,
        source: { uri: src },
    }

    if (alt) {
        imageProps.accessible = true
        imageProps.accessibilityLabel = alt
    }

    return (
        <View style={{ height: imageData.height }}>
            <Image
                key={node.key}
                {...imageProps}
                width={imageData.height}
                aspectRatio={imageData.aspectRatio}
                onLoad={(data) => {
                    setImageData({
                        height: Math.min(width - 100, data.source.width),
                        aspectRatio: data.source.width / data.source.height,
                    })
                }}
                contentFit="contain"
            />
        </View>
    )
}

const SELECTABLE_TEXT_RULE_KEYS = [
    'text',
    'strong',
    'em',
    's',
    'code_inline',
    'code_block',
    'link',
    'span',
] as const

const withSelectableText = (
    rule: ((...props: any[]) => ReactNode) | undefined,
    selectable: boolean
) => {
    if (!rule || !selectable) return rule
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

const createRenderRules = (selectable = true): Record<string, (...props: any) => ReactNode> => {
    const defaultTextRules: Record<string, (...props: any) => ReactNode> = {}
    for (const key of SELECTABLE_TEXT_RULE_KEYS) {
        const wrapped = withSelectableText(
            defaultRenderRules?.[key] as ((...props: any[]) => ReactNode) | undefined,
            selectable
        )
        if (wrapped) defaultTextRules[key] = wrapped
    }

    return {
        ...defaultTextRules,
        fence: (node: any, children: any, parent: any, styles: any, inheritedStyles = {}) => {
            let { content, sourceInfo } = node
            if (
                typeof node.content === 'string' &&
                node.content.charAt(node.content.length - 1) === '\n'
            ) {
                content = node.content.substring(0, node.content.length - 1)
            }
            return (
                <View key={node.key}>
                    <View style={styles.fenceHeader}>
                        <Text style={{ color: styles.fenceHeader.color }}>
                            {sourceInfo || 'Code'}
                        </Text>
                        {content && (
                            <IconButton
                                iconName="copy"
                                variant="tertiary"
                                iconStyle={{ color: styles.fenceHeader.color }}
                                onPress={() => {
                                    setStringAsync(content)
                                        .then(() => {
                                            Logger.infoToast(
                                                t('chat.quickActions.toast.copiedCode')
                                            )
                                        })
                                        .catch(() => {
                                            Logger.errorToast(
                                                t('chat.quickActions.toast.copyFailed')
                                            )
                                        })
                                }}
                            />
                        )}
                    </View>
                    <Text selectable={selectable} style={[inheritedStyles, styles.fence]}>
                        {content}
                    </Text>
                </View>
            )
        },
        double_quote: (node: any, children: any, parent: any, styles: any) => {
            const quotes = {
                english: ['“', '”'],
                low9: ['„', '”'],
                reversed9: ['‟', '”'],
                ascii: ['"', '"'],
                guillemet: ['«', '»'],
            }

            const quoteType = (node.sourceMeta?.quoteType ??
                node.meta?.quoteType ??
                'english') as keyof typeof quotes
            let [open, close] = quotes[quoteType] || quotes.english
            if (node.sourceMeta?.dangling) close = ''
            return (
                <Text key={node.key} selectable={selectable} style={styles.double_quote}>
                    {open}
                    {children}
                    {close}
                </Text>
            )
        },
        latex_block: (node: any, children: any, parent: any, styles: any) => {
            const { content } = node
            return (
                <RaTeXView
                    latex={content ?? ''}
                    key={node.key}
                    style={styles.latex_block}
                    color={styles.latex_block.color}
                />
            )
        },
        latex_inline: (node: any, children: any, parent: any, styles: any) => {
            const { content } = node
            return (
                <RaTeXView
                    latex={content ?? ''}
                    key={node.key}
                    style={styles.latex_inline}
                    color={styles.latex_inline.color}
                />
            )
        },

        textgroup: (node: any, children: any, parent: any, styles: any) => {
            const astChildrenArray = node.children || []
            const renderedChildrenArray = React.Children.toArray(children)

            const componentRuns: any[] = []
            let currentRunAst: any[] = []
            let currentRunRendered: any[] = []

            // Start with a fallback default, but it will update on the first non-neutral node
            let currentDir: 'ltr' | 'rtl' = 'ltr'
            let isFirstNode = true
            astChildrenArray.forEach((astChild: any, index: number) => {
                const renderedChild = renderedChildrenArray[index]
                if (!renderedChild) return

                let childDir = getDeepASTDirection(astChild)

                // If the node is neutral (like a softbreak), force it to adopt the current running direction
                if (childDir === 'neutral') {
                    childDir = currentDir
                }

                if (isFirstNode) {
                    currentDir = childDir
                    isFirstNode = false
                    currentRunAst.push(astChild)
                    currentRunRendered.push(renderedChild)
                } else if (childDir === currentDir) {
                    currentRunAst.push(astChild)
                    currentRunRendered.push(renderedChild)
                } else {
                    // A genuine direction switch happened (LTR <-> RTL)
                    componentRuns.push({
                        direction: currentDir,
                        renderedChildren: currentRunRendered,
                    })
                    currentDir = childDir
                    currentRunAst = [astChild]
                    currentRunRendered = [renderedChild]
                }
            })

            if (currentRunRendered.length > 0) {
                componentRuns.push({
                    direction: currentDir,
                    renderedChildren: currentRunRendered,
                })
            }

            return (
                <View key={node.key} style={{ width: '100%', flexWrap: 'wrap' }}>
                    {componentRuns.map((run, index) => {
                        const isRtl = run.direction === 'rtl'

                        return (
                            <Text
                                key={`run-${index}`}
                                selectable={selectable}
                                style={[
                                    {
                                        flexWrap: 'wrap',
                                        width: '100%',
                                        writingDirection: run.direction,
                                        textAlign: isRtl ? 'right' : 'left',
                                    },
                                    styles.textgroup,
                                ]}>
                                {isRtl ? '\u2067' : '\u2066'}
                                {run.renderedChildren}
                                {'\u2069'}
                            </Text>
                        )
                    })}
                </View>
            )
        },
        inline: (node: any, children: any, parent: any, styles: any) => {
            return (
                <Text
                    key={node.key}
                    selectable={selectable}
                    style={[{ flexWrap: 'wrap', width: '100%' }, styles.inline]}>
                    {children}
                </Text>
            )
        },
        image: (
            node: any,
            children: any,
            parent: any,
            styles: any,
            allowedImageHandlers: any,
            defaultImageHandler: any
        ) => {
            return (
                <ImageAdapter
                    key={node.key}
                    node={node}
                    parent={parent}
                    styles={styles}
                    allowedImageHandlers={allowedImageHandlers}
                    defaultImageHandler={defaultImageHandler}>
                    {children}
                </ImageAdapter>
            )
        },
    }
}

export namespace MarkdownStyle {
    export const Rules = MarkdownIt({ typographer: true }).use(doubleQuotePlugin).use(latexPlugin)

    export const RenderRules: Record<string, (...props: any) => ReactNode> = createRenderRules(true)
    const NonSelectableRenderRules: Record<string, (...props: any) => ReactNode> =
        createRenderRules(false)

    export const useCustomFormatting = (selectable = true) => {
        const mdStyle = useMarkdownStyle()

        const { markdown, rules, style } = useMemo(
            () => ({
                markdown: Rules,
                rules: selectable ? RenderRules : NonSelectableRenderRules,
                style: mdStyle,
            }),
            [mdStyle, selectable]
        )
        return { markdown, rules, style }
    }

    export const useMarkdownStyle = () => {
        const { color, spacing, borderRadius } = Theme.useTheme()
        const { fontSize, textWeight } = ChatStyle.useChatStyle()
        const fontFamily = useChatFontFamily()

        const getModifiedFontSize = useCallback(
            (size: number) =>
                Math.max(ChatStyle.MIN_FONT_SIZE, ChatStyle.sizeModifierMap[fontSize] + size),
            [fontSize]
        )

        const getModifiedFontWeight = useCallback(
            (weight: number) => {
                const newWeight = Math.max(
                    200,
                    Math.min(900, weight + (ChatStyle.weightModifierMap?.[textWeight] ?? 0))
                )
                return `${newWeight}` as any
            },
            [textWeight]
        )

        return useMemo(() => {
            const textFont = fontFamily ? { fontFamily } : {}
            const bodyFontSize = getModifiedFontSize(14)
            const bodyLineHeight = Math.round(bodyFontSize * 1.5)
            const getHeadingMetrics = (size: number) => {
                const headingFontSize = getModifiedFontSize(size)
                return {
                    fontSize: headingFontSize,
                    lineHeight: Math.round(headingFontSize * 1.3),
                }
            }
            return StyleSheet.create({
                double_quote: { color: color.chat.markdown.quote, ...textFont },
                // The main container
                body: {
                    color: color.chat.text,
                    textAlign: 'auto',
                    backgroundColor: 'transparent',
                    ...textFont,
                },

                // Headings
                heading1: {
                    flexDirection: 'row',
                    ...getHeadingMetrics(32),
                    fontWeight: getModifiedFontWeight(500),
                    marginTop: spacing.m,
                    marginBottom: spacing.s,
                    ...textFont,
                },
                heading2: {
                    flexDirection: 'row',
                    ...getHeadingMetrics(24),
                    fontWeight: getModifiedFontWeight(500),
                    marginTop: spacing.m,
                    marginBottom: spacing.s,
                    ...textFont,
                },
                heading3: {
                    flexDirection: 'row',
                    ...getHeadingMetrics(18),
                    fontWeight: getModifiedFontWeight(500),
                    marginTop: spacing.sm,
                    marginBottom: spacing.s,
                    ...textFont,
                },
                heading4: {
                    flexDirection: 'row',
                    ...getHeadingMetrics(16),
                    fontWeight: getModifiedFontWeight(500),
                    marginTop: spacing.sm,
                    marginBottom: spacing.s,
                    ...textFont,
                },
                heading5: {
                    flexDirection: 'row',
                    ...getHeadingMetrics(13),
                    fontWeight: getModifiedFontWeight(500),
                    ...textFont,
                },
                heading6: {
                    flexDirection: 'row',
                    ...getHeadingMetrics(11),
                    fontWeight: getModifiedFontWeight(500),
                    ...textFont,
                },

                // Horizontal Rule
                hr: {
                    backgroundColor: color.primary._500,
                    height: 1,
                    marginTop: spacing.m,
                },

                // Emphasis
                strong: {
                    fontWeight: getModifiedFontWeight(700),
                    ...textFont,
                },
                em: {
                    fontStyle: 'italic',
                    color: withAlpha(color.chat.markdown.emphasis, 0.9),
                    ...textFont,
                },
                s: {
                    textDecorationLine: 'line-through',
                    color: color.chat.metadata,
                    ...textFont,
                },

                // Blockquotes
                blockquote: {
                    backgroundColor: color.chat.markdown.blockquote.background,
                    borderColor: color.chat.markdown.blockquote.border,
                    borderLeftWidth: 4,
                    marginLeft: spacing.sm,
                    marginVertical: spacing.s,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.s,
                    color: color.chat.markdown.blockquote.text,
                    lineHeight: bodyLineHeight,
                    ...textFont,
                },

                // Lists
                bullet_list: {
                    marginVertical: spacing.sm,
                },
                ordered_list: {
                    marginVertical: spacing.sm,
                },
                list_item: {
                    flexDirection: 'row',
                    justifyContent: 'flex-start',
                },
                // @pseudo class, does not have a unique render rule
                bullet_list_icon: {
                    color: color.chat.metadata,
                    marginLeft: spacing.m,
                    marginRight: spacing.m,
                    ...textFont,
                },
                // @pseudo class, does not have a unique render rule
                bullet_list_content: {
                    flex: 1,
                },
                // @pseudo class, does not have a unique render rule
                ordered_list_icon: {
                    color: color.chat.metadata,
                    marginLeft: spacing.m,
                    marginRight: spacing.m,
                    ...textFont,
                },
                // @pseudo class, does not have a unique render rule
                ordered_list_content: {
                    flex: 1,
                },

                // Code
                code_inline: {
                    color: color.chat.markdown.inlineCode.text,
                    backgroundColor: color.chat.markdown.inlineCode.background,
                    paddingHorizontal: spacing.m,
                    flex: 1,
                    borderRadius: 4,
                    ...Platform.select({
                        ios: {
                            fontFamily: 'Courier',
                        },
                        android: {
                            fontFamily: 'monospace',
                        },
                    }),
                },
                code_block: {
                    color: color.chat.markdown.codeBlock.text,
                    borderWidth: 1,
                    borderColor: color.chat.markdown.codeBlock.headerBackground,
                    backgroundColor: color.chat.markdown.codeBlock.background,
                    padding: 4,
                    borderRadius: 8,
                    ...Platform.select({
                        ios: {
                            fontFamily: 'Courier',
                        },
                        android: {
                            fontFamily: 'monospace',
                        },
                    }),
                },
                fence: {
                    color: color.chat.markdown.codeBlock.text,
                    backgroundColor: color.chat.markdown.codeBlock.background,
                    borderColor: color.chat.markdown.codeBlock.headerBackground,
                    borderWidth: 2,
                    paddingLeft: spacing.l,
                    paddingRight: spacing.l,
                    paddingVertical: spacing.m,
                    marginBottom: spacing.m,
                    borderBottomLeftRadius: borderRadius.m,
                    borderBottomRightRadius: borderRadius.m,
                    ...Platform.select({
                        ios: {
                            fontFamily: 'Courier',
                        },
                        android: {
                            fontFamily: 'monospace',
                        },
                    }),
                },

                fenceHeader: {
                    color: color.chat.markdown.codeBlock.headerText,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingVertical: 4,
                    paddingHorizontal: 12,
                    backgroundColor: color.chat.markdown.codeBlock.headerBackground,
                    borderTopLeftRadius: borderRadius.m,
                    borderTopRightRadius: borderRadius.m,
                    marginTop: spacing.sm,
                },

                // Tables
                table: {
                    borderWidth: 2,
                    borderColor: color.chat.markdown.table.border,
                    borderRadius: borderRadius.m,
                    marginBottom: spacing.m,
                    overflow: 'hidden',
                },
                thead: {
                    backgroundColor: color.chat.markdown.table.headerBackground,
                },
                tbody: {
                    backgroundColor: color.chat.markdown.table.background,
                },
                th: {
                    flex: 1,
                    padding: 8,
                    ...textFont,
                },
                tr: {
                    borderBottomWidth: 1,
                    borderColor: color.chat.markdown.table.border,
                    flexDirection: 'row',
                    fontSize: getModifiedFontSize(14),
                    ...textFont,
                },
                td: {
                    flex: 1,
                    padding: 8,
                    ...textFont,
                },

                // Links
                link: {
                    color: color.chat.markdown.link,
                    textDecorationLine: 'underline',
                    ...textFont,
                },
                blocklink: {
                    flex: 1,
                    borderColor: color.chat.markdown.link,
                    borderBottomWidth: 1,
                },

                // Images
                image: {
                    flex: 1,
                    minWidth: 30,
                    minHeight: 30,
                },

                // Text Output
                text: { ...textFont },

                textgroup: {
                    fontWeight: getModifiedFontWeight(400),
                    width: '100%',
                    lineHeight: bodyLineHeight,
                    ...textFont,
                },
                latex_inline: {
                    color: color.chat.text,
                    fontSize: getModifiedFontSize(16),
                },
                latex_block: {
                    color: color.chat.text,
                    fontSize: getModifiedFontSize(16),
                    marginTop: spacing.l,
                    marginBottom: spacing.sm,
                },
                paragraph: {
                    flexWrap: 'wrap',
                    textAlign: 'auto',
                    marginTop: spacing.s,
                    marginBottom: spacing.sm,
                    fontSize: bodyFontSize,
                    lineHeight: bodyLineHeight,
                    ...textFont,
                },

                hardbreak: {
                    width: '100%',
                    height: 1,
                },
                softbreak: {},

                // Believe these are never used but retained for completeness
                pre: {},
                inline: { ...textFont },
                span: { ...textFont },
            })
        }, [color, spacing, borderRadius, getModifiedFontSize, getModifiedFontWeight, fontFamily])
    }
}
