import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import IconButton from '@components/buttons/IconButton'
import DownloadNotice from '@components/downloads/DownloadNotice'
import GuideHost from '@components/guides/GuideHost'
import GuideTarget from '@components/guides/GuideTarget'
import AvatarViewer from '@components/views/AvatarViewer'
import Drawer from '@components/views/Drawer'
import { FloatingBottomGradient } from '@components/views/GlassSurface'
import HeaderButton from '@components/views/HeaderButton'
import HeaderTitle from '@components/views/HeaderTitle'
import { NoticeStack } from '@components/views/Notice'
import OperationNotices from '@components/views/OperationNotices'
import SettingsDrawer from '@components/views/SettingsDrawer'
import { AppSettings } from '@lib/constants/appSettings'
import { Characters } from '@lib/state/characters'
import { Chats } from '@lib/state/chat'
import { Logger } from '@lib/state/Logger'
import { FileUtils } from '@lib/utils/File'
import ChatInput from '@screens/ChatScreen/ChatInput'
import ChatsDrawer from '@screens/ChatScreen/ChatsDrawer'
import ChatWindow from '@screens/ChatScreen/ChatWindow'

import AuthorNoteSheet from './AuthorNote'
import AuthorNoteEditor from './AuthorNote/AuthorNoteEditor'
import ChatHeaderTitle from './ChatHeaderTitle'
import ChatEditor from './ChatWindow/ChatEditor'
import ChatNotices from './ChatNotices'
import CreatorNotesSheet from './CreatorNotesSheet'
import PersonaPickerSheet from './PersonaPickerSheet'
import SummarySheet from './Summaries'

const ChatScreen = () => {
    const { t } = useTranslation()
    const insets = useSafeAreaInsets()
    const [showCreatorNotes, setShowCreatorNotes] = useState(false)
    const { clearCharacterSelection, characterId, characterName } = Characters.useCharacterState(
        useShallow((state) => ({
            clearCharacterSelection: state.unloadCard,
            characterId: state.id,
            characterName: state.card?.name,
        }))
    )
    const userId = Characters.useUserStore(useShallow((state) => state.id))

    const { height } = useReanimatedKeyboardAnimation()
    const [transparentChatInput] = useMMKVBoolean(AppSettings.TransparentChatInput)
    const animatedStyle = useAnimatedStyle(() => {
        // Use max(insets.bottom, -height.value) so insets.bottom is applied when closed
        // without double-counting the bottom inset when the keyboard is open.
        return {
            paddingBottom: Math.max(insets.bottom, -height.value),
            flex: 1,
        }
    })

    const { chatId, setId, resetId, scrollData } = Chats.useChat()

    const { showSettings, showChats } = Drawer.useDrawerStore(
        useShallow((state) => ({
            showSettings: state.values?.[Drawer.ID.SETTINGS],
            showChats: state.values?.[Drawer.ID.CHATLIST],
        }))
    )

    useEffect(() => {
        return () => {
            clearCharacterSelection()
            resetId()
        }
    }, [clearCharacterSelection, resetId])

    const handleCreateChat = async () => {
        if (characterId)
            Chats.actions.createChat(characterId).then((chatId) => {
                if (chatId) setId(chatId)
            })
    }

    const handleImportChat = async () => {
        if (!characterId || !userId) {
            Logger.errorToast(t('chat.import.errors.noChatCharacter'))
            return
        }
        const file = await FileUtils.pickText({ type: 'application/json' })
        if (!file.success) return
        try {
            await Chats.actions.importChat(characterId, JSON.parse(file.data))
        } catch (error) {
            Logger.errorToast(t('chat.import.errors.failedToImport'))
            Logger.error(String(error))
        }
    }

    const renderHeaderButtonRight = () => {
        return (
            !showSettings && (
                <GuideTarget
                    id="chat.history"
                    style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {!showChats ? (
                        <IconButton
                            viewStyle={{
                                marginRight: 16,
                            }}
                            iconName="plus"
                            variant="tertiary"
                            iconSize={24}
                            onPress={handleCreateChat}
                        />
                    ) : (
                        <IconButton
                            viewStyle={{
                                marginRight: 16,
                            }}
                            iconName="upload"
                            variant="tertiary"
                            iconSize={20}
                            onPress={handleImportChat}
                        />
                    )}
                    <Drawer.Button drawerID={Drawer.ID.CHATLIST} openIcon="message" />
                </GuideTarget>
            )
        )
    }

    const renderHeaderButtonLeft = () => {
        return !showChats && <Drawer.Button drawerID={Drawer.ID.SETTINGS} />
    }

    const renderHeaderTitle = () => {
        if (showSettings || showChats || !characterName?.trim()) return null
        return <ChatHeaderTitle onPress={() => setShowCreatorNotes(true)} />
    }

    return (
        <Drawer.Gesture
            config={[
                {
                    drawerID: Drawer.ID.CHATLIST,
                    openDirection: 'left',
                    closeDirection: 'right',
                },
                {
                    drawerID: Drawer.ID.SETTINGS,
                    openDirection: 'right',
                    closeDirection: 'left',
                },
            ]}>
            <View
                style={{
                    flex: 1,
                    backgroundColor: 'transparent',
                }}>
                <Animated.View style={animatedStyle}>
                    <HeaderTitle headerTitle={renderHeaderTitle} />
                    <GuideHost
                        id="chat-ui"
                        enabled={!showSettings && !showChats && typeof chatId === 'number'}
                    />
                    <HeaderButton
                        headerLeft={renderHeaderButtonLeft}
                        headerRight={renderHeaderButtonRight}
                    />
                    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
                        {typeof chatId === 'number' && (
                            <ChatWindow chatId={chatId} scrollData={scrollData} />
                        )}
                        <FloatingBottomGradient visible={!transparentChatInput} height={84} />
                        <ChatInput />
                        <AvatarViewer />
                        <ChatEditor />
                        <CreatorNotesSheet
                            visible={showCreatorNotes}
                            onClose={() => setShowCreatorNotes(false)}
                        />
                        <SummarySheet />
                        <AuthorNoteSheet />
                        <AuthorNoteEditor />
                        <PersonaPickerSheet />
                        <NoticeStack>
                            <OperationNotices />
                            {typeof chatId === 'number' && <ChatNotices chatId={chatId} />}
                            <DownloadNotice />
                        </NoticeStack>
                    </View>
                </Animated.View>

                {/**Drawer has to be outside of the KeyboardAvoidingView */}
                <SettingsDrawer />
                <ChatsDrawer />
            </View>
        </Drawer.Gesture>
    )
}

export default ChatScreen
