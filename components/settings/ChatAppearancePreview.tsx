import AntDesign from '@react-native-vector-icons/ant-design/static'
import { ImageBackground } from 'expo-image'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, StyleSheet, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'

import TText from '@components/text/TText'
import { FloatingBottomGradient, GlassSurface } from '@components/views/GlassSurface'
import { AppSettings, AppSettingsDefault } from '@lib/constants/appSettings'
import { useChatBubbleStyle, useChatComposerStyles } from '@lib/hooks/useChatBubbleStyle'
import { useBackgroundStore } from '@lib/state/BackgroundImage'
import { Characters } from '@lib/state/characters'
import type { ChatMessage } from '@lib/state/chat'
import { isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { resolveChatBackground } from '@lib/utils/chatBackground'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { AppDirectory } from '@lib/utils/File'
import ChatFrame from '@screens/ChatScreen/ChatWindow/ChatFrame'
import ChatText from '@screens/ChatScreen/ChatWindow/ChatText'

const previewDate = new Date(2025, 0, 1, 10, 24)
const previewEntry = (id: number, isUser: boolean, name: string, content: string): ChatMessage => ({
    id: id,
    chat_id: -1,
    name: name,
    is_user: isUser,
    order: 0,
    swipe_id: 0,
    attachments: [],
    swipes: [
        {
            id: id,
            entry_id: id,
            swipe: content,
            active: true,
            send_date: previewDate,
            gen_started: previewDate,
            gen_finished: previewDate,
            timings: null,
            token_length: null,
            reset_length: null,
        },
    ],
})

const ChatAppearancePreview = ({
    characterBackground = false,
}: {
    characterBackground?: boolean
}) => {
    const { t } = useTranslation()
    const { color, spacing } = Theme.useTheme()
    const lightTheme = isLightTheme(color)
    const chatFontFamily = useChatFontFamily()
    const bubbleStyle = useChatBubbleStyle()
    const userBubbleStyle = useChatBubbleStyle(true)
    const {
        transparent: transparentInput,
        inputBackgroundColor,
        iconBackdropColor,
    } = useChatComposerStyles()
    const [useCharacterAvatar] = useMMKVBoolean(AppSettings.CharacterAvatarBackground)
    const [failedAvatarUri, setFailedAvatarUri] = useState<string | null>(null)
    const image = useBackgroundStore((state) => state.image)
    const avatarBlur = useBackgroundStore((state) => state.avatarBlur)
    const avatarDim = useBackgroundStore((state) => state.avatarDim)
    const characterName = Characters.useCharacterState((state) => state.card?.name)
    const characterImageId = Characters.useCharacterState((state) => state.card?.image_id)
    const characterImage = Characters.useCharacterState((state) => state.card?.background_image)
    const userName = Characters.useUserStore((state) => state.card?.name)
    const entries = [
        previewEntry(
            -100,
            true,
            userName ?? t('settings.appearance.previewUser'),
            t('settings.appearance.previewQuestion')
        ),
        previewEntry(
            -101,
            false,
            characterName ?? t('settings.appearance.previewCharacter'),
            t('settings.appearance.previewAnswer')
        ),
    ]
    const characterAvatarUri =
        typeof characterImageId === 'number' && characterImageId >= 0
            ? Characters.getCardImageUri(characterImageId)
            : undefined
    const resolvedBackground = resolveChatBackground({
        useCharacterAvatar:
            useCharacterAvatar ?? AppSettingsDefault[AppSettings.CharacterAvatarBackground],
        characterImageId,
        characterImageUri: characterAvatarUri,
        avatarLoadFailed: !!characterAvatarUri && failedAvatarUri === characterAvatarUri,
        characterBackgroundImage: characterBackground ? characterImage : null,
        characterBackgroundUri:
            characterBackground && typeof characterImage === 'number' && characterImage >= 0
                ? Characters.getCardImageUri(characterImage)
                : undefined,
        globalImage: image,
        globalImageUri: image ? AppDirectory.Assets + image : undefined,
        avatarBlur,
        avatarDim,
    })
    return (
        <View
            style={{
                padding: 8,
                borderRadius: 16,
                backgroundColor: color.neutral._100,
            }}>
            <TText color="400">
                {t('settings.appearance.preview')} · {color.name}
            </TText>
            <View
                style={{
                    backgroundColor: color.neutral._100,
                    borderRadius: 16,
                    overflow: 'hidden',
                    borderWidth: 1,
                    borderColor: color.neutral._300,
                }}>
                {resolvedBackground.kind === 'avatar' && (
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Image
                            source={{ uri: resolvedBackground.uri }}
                            resizeMode="cover"
                            blurRadius={resolvedBackground.blurRadius}
                            style={StyleSheet.absoluteFill}
                            onError={() => setFailedAvatarUri(resolvedBackground.uri)}
                        />
                        <View
                            pointerEvents="none"
                            style={[
                                StyleSheet.absoluteFill,
                                {
                                    backgroundColor: withAlpha(
                                        color.neutral._100,
                                        resolvedBackground.dimOpacity
                                    ),
                                },
                            ]}
                        />
                    </View>
                )}
                {resolvedBackground.kind === 'wallpaper' && (
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <ImageBackground
                            source={{ uri: resolvedBackground.uri }}
                            cachePolicy="none"
                            style={StyleSheet.absoluteFill}
                        />
                    </View>
                )}
                <FloatingBottomGradient
                    visible={!transparentInput}
                    height={64}
                    style={{ zIndex: 0 }}
                />
                <View style={{ padding: 8, zIndex: 1 }}>
                    <View pointerEvents="none" style={{ rowGap: 12 }}>
                        {entries.map((entry, index) => (
                            <ChatFrame
                                key={entry.id}
                                entry={entry}
                                index={index + 1}
                                isGenerating={false}>
                                <View style={entry.is_user ? userBubbleStyle : bubbleStyle}>
                                    <ChatText swipeText={entry.swipes[0].swipe} />
                                </View>
                            </ChatFrame>
                        ))}
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'flex-end',
                                columnGap: 10,
                            }}>
                            <GlassSurface
                                transparent={transparentInput}
                                borderRadius={24}
                                alpha={0.82}
                                containerStyle={{ flex: 1, minWidth: 0 }}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    columnGap: spacing.m,
                                    paddingLeft: 10,
                                    paddingRight: 12,
                                    paddingVertical: 10,
                                    minHeight: 48,
                                }}>
                                <AntDesign name="up" size={18} color={color.text._400} />
                                <AntDesign
                                    name="paper-clip"
                                    size={18}
                                    color={color.text._400}
                                    style={{
                                        padding: 4,
                                        backgroundColor: iconBackdropColor,
                                        borderRadius: 16,
                                    }}
                                />
                                <View
                                    style={{
                                        flex: 1,
                                        minWidth: 0,
                                        backgroundColor: inputBackgroundColor,
                                        paddingVertical: 2,
                                    }}>
                                    <TText
                                        style={[
                                            {
                                                color: transparentInput
                                                    ? withAlpha(
                                                          color.text._100,
                                                          lightTheme ? 0.58 : 0.68
                                                      )
                                                    : withAlpha(
                                                          color.text._100,
                                                          lightTheme ? 0.45 : 0.5
                                                      ),
                                            },
                                            chatFontFamily
                                                ? { fontFamily: chatFontFamily }
                                                : undefined,
                                        ]}>
                                        {t('settings.appearance.previewInput')}
                                    </TText>
                                </View>
                            </GlassSurface>
                            <GlassSurface
                                transparent={transparentInput}
                                borderRadius={24}
                                alpha={0.82}
                                containerStyle={{ alignSelf: 'flex-end' }}>
                                <View
                                    style={{
                                        width: 48,
                                        height: 48,
                                        borderRadius: 24,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        backgroundColor: 'transparent',
                                    }}>
                                    <AntDesign
                                        name="arrow-up"
                                        size={20}
                                        color={
                                            transparentInput
                                                ? withAlpha(
                                                      color.text._100,
                                                      lightTheme ? 0.65 : 0.72
                                                  )
                                                : color.text._300
                                        }
                                    />
                                </View>
                            </GlassSurface>
                        </View>
                    </View>
                </View>
            </View>
        </View>
    )
}

export default ChatAppearancePreview
