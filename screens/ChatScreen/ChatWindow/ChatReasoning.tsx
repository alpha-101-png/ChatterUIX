import { useTranslation } from 'react-i18next'
import Markdown from 'react-native-markdown-display'
import { useMMKVBoolean } from 'react-native-mmkv'

import Accordion from '@components/views/Accordion'
import { AppSettings } from '@lib/constants/appSettings'
import { MarkdownStyle } from '@lib/markdown/Markdown'
import { Theme } from '@lib/theme/ThemeManager'

const ChatReasoning = ({
    content,
    generating = false,
    selectable = true,
}: {
    content: string
    generating?: boolean
    selectable?: boolean
}) => {
    const { color } = Theme.useTheme()
    const [transparentChatUI] = useMMKVBoolean(AppSettings.TransparentChatUI)
    const { t } = useTranslation()
    const { markdown, rules, style } = MarkdownStyle.useCustomFormatting(selectable)
    return (
        <Accordion
            label={t(generating ? 'chat.reasoning.generating' : 'chat.reasoning.label')}
            accordionStyle={{
                backgroundColor: transparentChatUI
                    ? 'transparent'
                    : color.chat.section.headerBackground,
                borderColor: color.chat.section.border,
                borderWidth: 1,
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                borderTopLeftRadius: 8,
                borderTopRightRadius: 8,
            }}
            bodyStyle={{
                backgroundColor: transparentChatUI ? 'transparent' : color.chat.section.background,
                borderColor: color.chat.section.border,
            }}
            labelStyle={{ color: color.chat.section.headerText }}
            iconColor={color.chat.section.headerText}
            style={{ flex: 1 }}>
            <Markdown mergeStyle={false} markdownit={markdown} rules={rules} style={style}>
                {content}
            </Markdown>
        </Accordion>
    )
}
export default ChatReasoning
