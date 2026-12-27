import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Modal, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useShallow } from 'zustand/react/shallow'

import ThemedButton from '@components/buttons/ThemedButton'
import CharacterLorebookPickerModal from '@components/lorebooks/CharacterLorebookPickerModal'
import Avatar from '@components/views/Avatar'
import FadeBackrop from '@components/views/FadeBackdrop'
import { Characters } from '@lib/state/characters'
import { useAvatarViewerStore } from '@lib/state/components/AvatarViewer'
import { useAttachedLorebookIds } from '@lib/state/lorebooks'
import { getShadowColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

type AvatarViewerProps = {
    editorButton?: boolean
}

const AvatarViewer: React.FC<AvatarViewerProps> = ({ editorButton = true }) => {
    const router = useRouter()
    const styles = useStyles()
    const { t } = useTranslation()

    const { show, setShow, isUser } = useAvatarViewerStore(
        useShallow((state) => ({
            show: state.showViewer,
            setShow: state.setShow,
            isUser: state.isUser,
        }))
    )

    const { characterId, characterName, characterImageId } = Characters.useCharacterState(
        useShallow((state) => ({
            characterId: state.id,
            characterName: state.card?.name,
            characterImageId: state.card?.image_id,
        }))
    )

    const { userName, userImageId } = Characters.useUserStore(
        useShallow((state) => ({
            userName: state.card?.name,
            userImageId: state.card?.image_id,
        }))
    )

    const [aspectRatio, setAspectRatio] = useState(1)
    const [showLorebookPicker, setShowLorebookPicker] = useState(false)

    const canManageLorebooks = !isUser && characterId !== undefined
    const attachedLorebookIds = useAttachedLorebookIds(canManageLorebooks ? characterId : undefined)
    const attachedCount = attachedLorebookIds.length

    const imageId = isUser ? userImageId : characterImageId

    const name = isUser ? userName : characterName

    useEffect(() => {
        Image.getSize(
            Characters.getCardImageUri(imageId ?? -1),
            (width, height) => {
                setAspectRatio(width / height)
            },
            () => {
                setAspectRatio(1)
            }
        )
    }, [imageId])

    const handleCloseAll = () => {
        setShowLorebookPicker(false)
        setShow(false)
    }

    const pickerVisible = show && showLorebookPicker && canManageLorebooks
    const previewVisible = show && !pickerVisible

    const lorebooksLabel =
        attachedCount > 0
            ? t('lorebook.buttonWithCount', {
                  count: attachedCount,
                  defaultValue: 'Lorebooks ({{count}})',
              })
            : t('lorebook.title')

    return (
        <>
            <Modal
                transparent
                statusBarTranslucent
                navigationBarTranslucent
                style={styles.modal}
                animationType="fade"
                visible={previewVisible}
                onRequestClose={handleCloseAll}>
                <FadeBackrop handleOverlayClick={handleCloseAll} />
                <View style={styles.mainContainer}>
                    <Animated.View style={styles.bodyContainer} entering={FadeInDown}>
                        <Avatar
                            contentFit="cover"
                            targetImage={Characters.getCardImageUri(imageId ?? -1)}
                            style={[styles.avatar, { aspectRatio: aspectRatio }]}
                        />
                        <Text style={styles.name}>{name}</Text>
                        {(editorButton || canManageLorebooks) && (
                            <View style={styles.buttonContainer}>
                                {editorButton && (
                                    <ThemedButton
                                        label={t('common.actions.edit')}
                                        iconName="edit"
                                        iconSize={18}
                                        variant="secondary"
                                        viewStyle={styles.actionButton}
                                        onPress={() => {
                                            triggerSelectionHaptic()
                                            router.push(isUser ? '/users' : '/characterEditor')
                                            handleCloseAll()
                                        }}
                                    />
                                )}

                                {canManageLorebooks && (
                                    <ThemedButton
                                        label={lorebooksLabel}
                                        iconName="book"
                                        iconSize={18}
                                        variant="secondary"
                                        viewStyle={styles.actionButton}
                                        labelStyle={styles.actionLabel}
                                        onPress={() => {
                                            triggerSelectionHaptic()
                                            setShowLorebookPicker(true)
                                        }}
                                    />
                                )}
                            </View>
                        )}
                    </Animated.View>
                </View>
            </Modal>

            {canManageLorebooks && (
                <CharacterLorebookPickerModal
                    visible={pickerVisible}
                    characterId={characterId}
                    characterName={characterName}
                    onClose={handleCloseAll}
                />
            )}
        </>
    )
}

export default AvatarViewer

const useStyles = () => {
    const { color, spacing, borderWidth, borderRadius, fontSize } = Theme.useTheme()
    return StyleSheet.create({
        modal: {
            flex: 1,
        },

        mainContainer: {
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
        },

        bodyContainer: {
            width: '86%',
            maxWidth: 360,
            shadowColor: getShadowColor(color.shadow),
            elevation: 10,
            paddingTop: spacing.xl2,
            paddingBottom: spacing.xl,
            paddingHorizontal: spacing.xl2,
            backgroundColor: color.neutral._100,
            borderRadius: borderRadius.xl,
            alignItems: 'center',
        },

        avatar: {
            height: undefined,
            width: '78%',
            borderRadius: spacing.xl,
            borderWidth: borderWidth.m,
            borderColor: color.primary._300,
        },

        name: {
            marginTop: spacing.l,
            fontSize: fontSize.xl,
            fontWeight: '500',
            color: color.text._100,
        },

        buttonContainer: {
            marginTop: spacing.xl,
            width: '100%',
            flexDirection: 'row',
            columnGap: spacing.m,
        },

        actionButton: {
            flex: 1,
            minWidth: 0,
            paddingHorizontal: spacing.m,
        },

        actionLabel: {
            fontVariant: ['tabular-nums'],
        },
    })
}
