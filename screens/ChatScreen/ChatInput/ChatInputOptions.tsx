import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import GuideTarget from '@components/guides/GuideTarget'
import ContextMenu from '@components/views/ContextMenu'
import ContextUsage from '@components/views/ContextUsage'
import { useChatGenerating } from '@lib/engine/generation/hooks'
import { impersonateUser, useImpersonating } from '@lib/engine/impersonate'
import { useChatComposerStyles } from '@lib/hooks/useChatBubbleStyle'
import { Chats } from '@lib/state/chat'
import { useSummaryPanelState } from '@lib/summaries/panelState'
import { Theme } from '@lib/theme/ThemeManager'

import { useAuthorNoteState } from '../AuthorNote'
import { usePersonaPickerState } from '../PersonaPickerSheet'

type ChatOptionsProps = {
    disabled: boolean
}

const ChatOptions: React.FC<ChatOptionsProps> = ({ disabled }) => {
    const { t } = useTranslation()
    const router = useRouter()
    const styles = useStyles()
    // The percentage-based graph follows the action rows instead of sizing the menu.
    const [optionsWidth, setOptionsWidth] = useState(0)
    const { ref } = useAuthorNoteState()
    const openPersonaPicker = usePersonaPickerState((state) => state.open)
    const chatId = Chats.useChatState((state) => state.id)
    const isGenerating = useChatGenerating(chatId)
    const isImpersonating = useImpersonating(chatId)
    const openSummaries = useSummaryPanelState((state) => state.open)

    return (
        <ContextMenu disabled={disabled} placement="top">
            <GuideTarget id="chat.options">
                <ContextMenu.Trigger>
                    <AntDesign
                        name="up"
                        style={[styles.optionsButton, { opacity: disabled ? 0.5 : 1 }]}
                        size={18}
                    />
                </ContextMenu.Trigger>
            </GuideTarget>
            <ContextMenu.Body>
                <View style={{ width: optionsWidth, alignSelf: 'flex-start' }}>
                    <ContextUsage compact />
                </View>
                <ContextMenu.Divider />
                <View
                    style={{ alignSelf: 'flex-start' }}
                    onLayout={(event) =>
                        setOptionsWidth(Math.ceil(event.nativeEvent.layout.width))
                    }>
                    <ContextMenu.Button
                        closeOnPress={false}
                        onPress={(close) => {
                            close()
                            router.back()
                        }}
                        label={t('chat.input.actions.mainMenu')}
                        icon="left"
                    />
                    <ContextMenu.Button
                        label={t('chat.input.actions.persona')}
                        icon="user"
                        onPress={() => {
                            openPersonaPicker()
                        }}
                    />
                    <ContextMenu.Button
                        label={t('chat.input.actions.impersonate')}
                        icon="highlight"
                        disabled={chatId === undefined || isGenerating || isImpersonating}
                        onPress={() => {
                            if (chatId !== undefined) void impersonateUser(chatId)
                        }}
                    />
                    <ContextMenu.Button
                        label={t('summary.title')}
                        icon="file-text"
                        disabled={chatId === undefined}
                        onPress={() => {
                            if (chatId !== undefined) openSummaries(chatId)
                        }}
                    />
                    <ContextMenu.Button
                        onPress={() => {
                            ref?.current?.open()
                        }}
                        label={t('chat.input.actions.authorNotes')}
                        icon="book"
                    />
                    <ContextMenu.Button
                        closeOnPress={false}
                        onPress={(close) => {
                            close()
                            router.push('/characterEditor')
                        }}
                        label={t('chat.input.actions.editCharacter')}
                        icon="edit"
                    />
                </View>
            </ContextMenu.Body>
        </ContextMenu>
    )
}

export default ChatOptions

const useStyles = () => {
    const { color } = Theme.useTheme()
    const { iconBackdropColor } = useChatComposerStyles()

    return StyleSheet.create({
        optionsButton: {
            color: color.text._400,
            padding: 7,
            backgroundColor: iconBackdropColor,
            borderRadius: 17,
        },
    })
}
