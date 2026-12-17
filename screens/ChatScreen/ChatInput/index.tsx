import MaterialIcons from '@react-native-vector-icons/material-icons/static'
import { randomUUID } from 'expo-crypto'
import { Image } from 'expo-image'
import { launchImageLibraryAsync, requestMediaLibraryPermissionsAsync } from 'expo-image-picker'
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, Pressable, TouchableOpacity, View } from 'react-native'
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
import { AnimatedTextInput } from '@lib/components/AnimatedComponents'
import { AppSettings } from '@lib/constants/appSettings'
import { useChatGenerating, useCanStartGeneration } from '@lib/engine/generation/hooks'
import { abortGeneration } from '@lib/engine/generation/runtime'
import { submitMessage } from '@lib/engine/Inference'
import { useActiveProvider } from '@lib/hooks/ActiveProvider'
import { useUnfocusTextInput } from '@lib/hooks/UnfocusTextInput'
import { useChatComposerStyles } from '@lib/hooks/useChatBubbleStyle'
import { Chats } from '@lib/state/chat'
import { useChatControlLayoutState } from '@lib/state/components/ChatControls'
import { useChatInputTextStore } from '@lib/state/components/ChatInput'
import { Logger } from '@lib/state/Logger'
import { getContrastingColor } from '@lib/theme/contrast'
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
    const { color, borderRadius, spacing } = Theme.useTheme()
    const chatFontFamily = useChatFontFamily()
    const { transparent, containerStyle, inputBackgroundColor, iconBackdropColor } =
        useChatComposerStyles()
    const [sendOnEnter] = useMMKVBoolean(AppSettings.SendOnEnter)
    const [attachments, setAttachments] = useState<Attachment[]>([])
    const [hideOptions, setHideOptions] = useState(false)
    const cameraSheetRef = useBottomSheetRef()
    const recordingSheetRef = useBottomSheetRef()
    const setHeight = useChatControlLayoutState((state) => state.setInputHeight)

    const { chatId } = Chats.useChat()
    const { pickAudio, isPreparingAudio } = useAudioAttachmentPicker(chatId, (selected) => {
        setAttachments((current) => [...current, ...selected])
    })
    const isGenerating = useChatGenerating(chatId)
    const canGenerate = useCanStartGeneration(chatId)
    const sendDisabled =
        (isPreparingAudio && !isGenerating) ||
        (!canGenerate && !isGenerating) ||
        !chatId ||
        (!activeProvider && !isGenerating)
    const sendSpring = useSpringPress(sendDisabled)

    const { newMessage, setNewMessage, clearSubmittedText } = useChatInputTextStore(
        useShallow((state) => ({
            newMessage: state.text,
            setNewMessage: state.setText,
            clearSubmittedText: state.clearSubmittedText,
        }))
    )

    const abortResponse = async () => {
        triggerSelectionHaptic()
        Logger.info(t('chat.input.errors.abortGeneration'))
        if (chatId !== undefined) await abortGeneration(chatId)
    }

    const handleSend = async () => {
        if (!chatId || !canGenerate || isPreparingAudio) return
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
                    backgroundColor: transparent ? 'transparent' : undefined,
                }}>
                <GlassSurface
                    transparent={transparent}
                    borderRadius={26}
                    containerStyle={{ flex: 1 }}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'flex-end',
                        paddingLeft: 8,
                        paddingRight: 14,
                        paddingVertical: 6,
                        columnGap: 4,
                        minHeight: 52,
                    }}>
                    <Animated.View
                        layout={XAxisOnlyTransition}
                        style={{ minHeight: 38, justifyContent: 'center' }}>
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
                                        iconSize={19}
                                        iconStyle={{
                                            color: color.text._400,
                                            padding: 7,
                                            backgroundColor: iconBackdropColor,
                                            borderRadius: 16,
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
                                        borderRadius: 32,
                                    }}
                                    variant="tertiary"
                                    iconName="right"
                                    onPress={() => setHideOptions(false)}
                                />
                            </Animated.View>
                        )}
                    </Animated.View>
                    <AnimatedTextInput
                        layout={XAxisOnlyTransition}
                        ref={inputRef}
                        style={[
                            {
                                color: color.text._100,
                                backgroundColor: inputBackgroundColor,
                                flex: 1,
                                minHeight: 38,
                                maxHeight: 160,
                                paddingHorizontal: 6,
                                paddingVertical: 8,
                                textAlignVertical: 'center',
                            },
                            chatFontFamily ? { fontFamily: chatFontFamily } : undefined,
                        ]}
                        onPress={() => {
                            setHideOptions(!!newMessage)
                        }}
                        numberOfLines={8}
                        placeholder={
                            activeProvider
                                ? t('chat.input.message')
                                : mode === 'local'
                                  ? t('chat.input.noModelLoaded')
                                  : t('chat.input.noConnection')
                        }
                        editable={activeProvider}
                        placeholderTextColor={color.text._500}
                        value={newMessage}
                        onChangeText={(text) => {
                            setHideOptions(!!text)
                            setNewMessage(text)
                        }}
                        multiline
                        submitBehavior={
                            sendOnEnter ? (isPreparingAudio ? 'submit' : 'blurAndSubmit') : 'newline'
                        }
                        onSubmitEditing={sendOnEnter ? handleSend : undefined}
                    />
                </GlassSurface>

                <Animated.View layout={XAxisOnlyTransition}>
                    <Animated.View style={sendSpring.animatedStyle}>
                        <GlassSurface
                            transparent={transparent && !activeProvider}
                            borderRadius={999}
                            fillColor={
                                !activeProvider
                                    ? undefined
                                    : isGenerating
                                      ? color.error._500
                                      : color.primary._500
                            }
                            alpha={!activeProvider ? 0.8 : 0.94}>
                            <TouchableOpacity
                                disabled={sendDisabled}
                                onPressIn={sendSpring.onPressIn}
                                onPressOut={sendSpring.onPressOut}
                                style={{
                                    width: 52,
                                    height: 52,
                                    borderRadius: 999,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: !activeProvider
                                        ? 'transparent'
                                        : isGenerating
                                          ? color.error._500
                                          : color.primary._500,
                                }}
                                onPress={isGenerating ? abortResponse : handleSend}>
                                {isPreparingAudio && !isGenerating ? (
                                    <ThemedSpinner
                                        size={22}
                                        color={getContrastingColor(color.primary._500)}
                                    />
                                ) : (
                                    <MaterialIcons
                                        name={isGenerating ? 'stop' : 'send'}
                                        color={
                                            isGenerating
                                                ? getContrastingColor(color.error._500)
                                                : activeProvider
                                                  ? getContrastingColor(color.primary._500)
                                                  : color.text._500
                                        }
                                        size={22}
                                    />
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
