import AntDesign from '@react-native-vector-icons/ant-design/static'
import Octicons from '@react-native-vector-icons/octicons/static'
import { randomUUID } from 'expo-crypto'
import { Image } from 'expo-image'
import { launchImageLibraryAsync, requestMediaLibraryPermissionsAsync } from 'expo-image-picker'
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, Pressable, TextInput, TouchableOpacity, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated, {
    BounceIn,
    FadeIn,
    FadeOut,
    LinearTransition,
    ZoomOut,
} from 'react-native-reanimated'
import { useShallow } from 'zustand/react/shallow'

import IconButton from '@components/buttons/IconButton'
import AudioAttachment from '@components/media/AudioAttachment'
import AudioRecordingSheet from '@components/media/AudioRecordingSheet'
import Alert from '@components/views/Alert'
import { useBottomSheetRef } from '@components/views/BottomSheet'
import CameraSheet from '@components/views/CameraSheet'
import ContextMenu from '@components/views/ContextMenu'
import { GlassSurface } from '@components/views/GlassSurface'
import ThemedSpinner from '@components/views/ThemedSpinner'
import { XAxisOnlyTransition } from '@lib/animations/transitions'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { useAudioAttachmentPicker } from '@lib/audio/useAudioAttachmentPicker'
import { AppSettings } from '@lib/constants/appSettings'
import { useChatGenerating, useCanStartGeneration } from '@lib/engine/generation/hooks'
import { abortGeneration } from '@lib/engine/generation/runtime'
import { abortImpersonation, useImpersonating } from '@lib/engine/impersonate'
import { submitMessage } from '@lib/engine/Inference'
import { useActiveProvider } from '@lib/hooks/ActiveProvider'
import { useUnfocusTextInput } from '@lib/hooks/UnfocusTextInput'
import { useChatComposerStyles } from '@lib/hooks/useChatBubbleStyle'
import { Chats } from '@lib/state/chat'
import { useChatControlLayoutState } from '@lib/state/components/ChatControls'
import { useChatInputTextStore } from '@lib/state/components/ChatInput'
import { Logger } from '@lib/state/Logger'
import { getContrastingColor, isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { triggerLightImpactHaptic, triggerSelectionHaptic } from '@lib/utils/haptics'

import ChatOptions from './ChatInputOptions'

export type Attachment = {
    uri: string
    type: 'image' | 'audio' | 'document'
    name: string
}

const ChatInput = () => {
    const { t } = useTranslation()
    const inputRef = useUnfocusTextInput()
    const { available: activeProvider, mode } = useActiveProvider()
    const { color, borderRadius, spacing, fontSize } = Theme.useTheme()
    const lightTheme = isLightTheme(color)
    const chatFontFamily = useChatFontFamily()
    const { transparent, containerStyle, inputBackgroundColor, iconBackdropColor } =
        useChatComposerStyles()
    const [sendOnEnter] = useMMKVBoolean(AppSettings.SendOnEnter)
    const [attachments, setAttachments] = useState<Attachment[]>([])
    const [hideOptions, setHideOptions] = useState(false)
    const [isMultilineInput, setIsMultilineInput] = useState(false)
    const cameraSheetRef = useBottomSheetRef()
    const recordingSheetRef = useBottomSheetRef()
    const setHeight = useChatControlLayoutState((state) => state.setInputHeight)

    const { chatId } = Chats.useChat()
    const { pickAudio, isPreparingAudio } = useAudioAttachmentPicker(chatId, (selected) => {
        setAttachments((current) => [...current, ...selected])
    })
    const isGenerating = useChatGenerating(chatId)
    const isImpersonating = useImpersonating(chatId)
    const isStopping = isGenerating || isImpersonating
    const canGenerate = useCanStartGeneration(chatId)
    const sendDisabled =
        (isPreparingAudio && !isStopping) ||
        (!canGenerate && !isStopping) ||
        !chatId ||
        (!activeProvider && !isStopping)
    const sendSpring = useSpringPress(sendDisabled)

    const { newMessage, setNewMessage, clearSubmittedText } = useChatInputTextStore(
        useShallow((state) => ({
            newMessage: state.text,
            setNewMessage: state.setText,
            clearSubmittedText: state.clearSubmittedText,
        }))
    )

    const hasSendableContent = newMessage.trim().length > 0 || attachments.length > 0
    const showAccentFill = isStopping || (activeProvider && hasSendableContent)
    const sendButtonTransparent = transparent && !showAccentFill
    const sendFillColor = isStopping
        ? color.error._500
        : activeProvider && hasSendableContent
          ? color.primary._500
          : undefined
    const placeholderColor = transparent
        ? withAlpha(color.text._100, lightTheme ? 0.58 : 0.68)
        : withAlpha(color.text._100, lightTheme ? 0.45 : 0.5)
    const sendIconColor = isStopping
        ? getContrastingColor(color.error._500)
        : activeProvider && hasSendableContent
          ? getContrastingColor(color.primary._500)
          : activeProvider
            ? transparent
                ? withAlpha(color.text._100, lightTheme ? 0.65 : 0.72)
                : color.text._300
            : withAlpha(color.text._100, lightTheme ? 0.35 : 0.38)

    const abortResponse = async () => {
        triggerSelectionHaptic()
        if (chatId === undefined) return
        if (isImpersonating) {
            Logger.info(t('chat.input.errors.abortGeneration'))
            await abortImpersonation(chatId)
            return
        }
        Logger.info(t('chat.input.errors.abortGeneration'))
        await abortGeneration(chatId)
    }

    const handleSend = async () => {
        if (!chatId || !canGenerate || isPreparingAudio || isImpersonating) return
        triggerLightImpactHaptic()
        Keyboard.dismiss()
        try {
            const accepted = await submitMessage(chatId, {
                text: newMessage,
                attachmentUris: attachments.map((item) => item.uri),
            })
            if (accepted) {
                clearSubmittedText(chatId, newMessage)
                setAttachments((current) => current.filter((item) => !attachments.includes(item)))
            }
        } catch (error) {
            Logger.errorToast(t('chat.input.errors.failedToSend'))
            Logger.error(error)
        }
    }

    const handlePickImage = async () => {
        const permissionResult = await requestMediaLibraryPermissionsAsync()

        if (!permissionResult.granted) {
            Alert.alert({
                title: t('common.errors.permissionRequired'),
                description: t('chat.input.errors.permissionDescription'),
                buttons: [
                    {
                        label: t('common.actions.close'),
                    },
                ],
            })
            return
        }

        let result = await launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsMultipleSelection: true,
            aspect: [4, 3],
            quality: 1,
        })

        if (result.canceled) return

        const newAttachments = result.assets
            .map((item) => ({
                uri: item.uri,
                type: 'image',
                name: item.fileName,
            }))
            .filter((item) => !attachments.some((a) => a.name === item.name)) as Attachment[]

        return setAttachments([...attachments, ...newAttachments])
    }

    return (
        <Pressable
            onPress={() => {
                if (activeProvider) return
                if (mode === 'local') {
                    router.push('/models')
                } else router.push('/connections')
            }}
            onLayout={(e) => {
                setHeight(e.nativeEvent.layout.height)
            }}
            disabled={activeProvider}
            style={[
                {
                    position: 'absolute',
                    left: 14,
                    right: 14,
                    bottom: 8,
                    rowGap: spacing.m,
                    zIndex: 50,
                },
                transparent ? containerStyle : { backgroundColor: 'transparent' },
            ]}>
            <GlassSurface
                transparent={transparent}
                borderRadius={borderRadius.l}
                containerStyle={{ display: attachments.length > 0 ? 'flex' : 'none' }}>
                <Animated.FlatList
                    itemLayoutAnimation={LinearTransition}
                    style={{
                        backgroundColor: 'transparent',
                        borderRadius: borderRadius.l,
                    }}
                    horizontal
                    contentContainerStyle={{ columnGap: spacing.xl, padding: spacing.l }}
                    data={attachments}
                    keyExtractor={(item) => item.uri}
                    renderItem={({ item }) => {
                        return (
                            <Animated.View
                                entering={BounceIn}
                                exiting={ZoomOut.duration(100)}
                                style={{ alignItems: 'center', rowGap: 8 }}>
                                {item.type === 'image' ? (
                                    <Image
                                        source={{ uri: item.uri }}
                                        style={{
                                            width: 128,
                                            height: undefined,
                                            aspectRatio: 1,
                                            borderRadius: borderRadius.m,
                                            borderWidth: 1,
                                            borderColor: color.primary._500,
                                        }}
                                    />
                                ) : (
                                    <View style={{ width: 292, paddingRight: 32 }}>
                                        <AudioAttachment
                                            source={{
                                                uri: item.uri,
                                                name: item.name,
                                                chatId: chatId ?? -1,
                                            }}
                                        />
                                    </View>
                                )}

                                <IconButton
                                    iconName="close"
                                    iconSize={16}
                                    viewStyle={{
                                        position: 'absolute',
                                        top: 6,
                                        right: item.type === 'image' ? 6 : 0,
                                        paddingHorizontal: 5,
                                        paddingVertical: 5,
                                        borderRadius: borderRadius.xl3,
                                        borderWidth: 1,
                                        borderColor: color.neutral._400,
                                        backgroundColor: color.neutral._100,
                                    }}
                                    onPress={() => {
                                        setAttachments(attachments.filter((a) => a.uri !== item.uri))
                                    }}
                                />
                            </Animated.View>
                        )
                    }}
                />
            </GlassSurface>
            <AudioRecordingSheet
                ref={recordingSheetRef}
                chatId={chatId ?? -1}
                onAttach={(recording) => setAttachments((current) => [...current, recording])}
            />
            <CameraSheet
                onTakePicture={(picture) => {
                    setAttachments((attachments) => [
                        ...attachments,
                        {
                            name: randomUUID().toString(),
                            uri: picture.uri,
                            type: 'image',
                        },
                    ])
                }}
                ref={cameraSheetRef}
            />
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    columnGap: 10,
                    backgroundColor: 'transparent',
                }}>
                <GlassSurface
                    transparent={transparent}
                    borderRadius={24}
                    alpha={0.82}
                    containerStyle={{ flex: 1, minWidth: 0 }}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'flex-end',
                        paddingLeft: 8,
                        paddingRight: 12,
                        paddingVertical: 6,
                        columnGap: 4,
                        minHeight: 48,
                    }}>
                    <Animated.View
                        layout={XAxisOnlyTransition}
                        style={{ minHeight: 36, justifyContent: 'center' }}>
                        {!hideOptions && (
                            <Animated.View
                                entering={FadeIn}
                                exiting={FadeOut}
                                style={{
                                    flexDirection: 'row',
                                    columnGap: 4,
                                    alignItems: 'center',
                                }}>
                                <ChatOptions disabled={!activeProvider} />
                                <ContextMenu disabled={!activeProvider} placement="top">
                                    <ContextMenu.Trigger
                                        icon="paper-clip"
                                        iconSize={18}
                                        iconStyle={{
                                            color: color.text._400,
                                            padding: 7,
                                            backgroundColor: iconBackdropColor,
                                            borderRadius: 17,
                                            opacity: activeProvider ? 1 : 0.5,
                                        }}
                                    />
                                    <ContextMenu.Body>
                                        <ContextMenu.Button
                                            label={t('chat.input.actions.takePicture')}
                                            icon="camera"
                                            onPress={() => {
                                                cameraSheetRef.current?.open()
                                            }}
                                        />
                                        <ContextMenu.Button
                                            label={t('audio.record')}
                                            icon="audio"
                                            onPress={() => recordingSheetRef.current?.open()}
                                        />
                                        <ContextMenu.Button
                                            label={t('audio.add')}
                                            icon="sound"
                                            closeOnPress={false}
                                            onPress={async (close) => {
                                                close()
                                                try {
                                                    await pickAudio()
                                                } catch (error) {
                                                    Logger.errorToast(t('audio.addFailed'), error)
                                                }
                                            }}
                                        />
                                        <ContextMenu.Button
                                            label={t('chat.input.actions.addImage')}
                                            icon="picture"
                                            closeOnPress={false}
                                            onPress={async (close) => {
                                                close()
                                                handlePickImage()
                                            }}
                                        />
                                    </ContextMenu.Body>
                                </ContextMenu>
                            </Animated.View>
                        )}
                        {hideOptions && (
                            <Animated.View entering={FadeIn} exiting={FadeOut}>
                                <IconButton
                                    iconSize={18}
                                    iconStyle={{
                                        color: color.text._400,
                                    }}
                                    viewStyle={{
                                        paddingHorizontal: 6,
                                        paddingVertical: 6,
                                        backgroundColor: iconBackdropColor,
                                        borderRadius: 18,
                                    }}
                                    variant="tertiary"
                                    iconName="right"
                                    onPress={() => setHideOptions(false)}
                                />
                            </Animated.View>
                        )}
                    </Animated.View>
                    <TextInput
                        ref={inputRef}
                        style={[
                            {
                                color: color.text._100,
                                backgroundColor: inputBackgroundColor,
                                flex: 1,
                                minWidth: 0,
                                minHeight: 36,
                                maxHeight: 124,
                                fontSize: fontSize.l,
                                lineHeight: 22,
                                paddingHorizontal: 6,
                                paddingVertical: 7,
                                textAlignVertical: isMultilineInput ? 'top' : 'center',
                            },
                            chatFontFamily ? { fontFamily: chatFontFamily } : undefined,
                        ]}
                        onContentSizeChange={(e) => {
                            const contentHeight = e.nativeEvent.contentSize.height
                            setIsMultilineInput(contentHeight > 44)
                        }}
                        onPress={() => {
                            setHideOptions(!!newMessage)
                        }}
                        placeholder={
                            activeProvider
                                ? t('chat.input.message')
                                : mode === 'local'
                                  ? t('chat.input.noModelLoaded')
                                  : t('chat.input.noConnection')
                        }
                        editable={activeProvider && !isImpersonating}
                        placeholderTextColor={placeholderColor}
                        value={newMessage}
                        onChangeText={(text) => {
                            setHideOptions(!!text)
                            if (!text) setIsMultilineInput(false)
                            setNewMessage(text)
                        }}
                        multiline
                        submitBehavior={
                            sendOnEnter ? (isPreparingAudio ? 'submit' : 'blurAndSubmit') : 'newline'
                        }
                        onSubmitEditing={sendOnEnter ? handleSend : undefined}
                    />
                </GlassSurface>

                <Animated.View style={{ alignSelf: 'flex-end' }}>
                    <Animated.View style={sendSpring.animatedStyle}>
                        <GlassSurface
                            transparent={sendButtonTransparent}
                            borderRadius={24}
                            fillColor={sendFillColor}
                            alpha={showAccentFill ? 0.94 : 0.82}>
                            <TouchableOpacity
                                disabled={sendDisabled}
                                onPressIn={sendSpring.onPressIn}
                                onPressOut={sendSpring.onPressOut}
                                style={{
                                    width: 48,
                                    height: 48,
                                    borderRadius: 24,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: showAccentFill ? sendFillColor : 'transparent',
                                    opacity: !activeProvider && !isStopping ? 0.6 : 1,
                                }}
                                onPress={isStopping ? abortResponse : handleSend}>
                                {isPreparingAudio && !isStopping ? (
                                    <ThemedSpinner size={20} color={sendIconColor} />
                                ) : isStopping ? (
                                    <Octicons name="square" color={sendIconColor} size={16} />
                                ) : (
                                    <AntDesign name="arrow-up" color={sendIconColor} size={20} />
                                )}
                            </TouchableOpacity>
                        </GlassSurface>
                    </Animated.View>
                </Animated.View>
            </View>
        </Pressable>
    )
}

export default ChatInput
