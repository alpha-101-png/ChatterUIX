import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useRouter } from 'expo-router'
import type { ComponentProps, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import GuideTarget from '@components/guides/GuideTarget'
import { useBottomSheetRef } from '@components/views/BottomSheet'
import { GlassSurface } from '@components/views/GlassSurface'
import InputSheet from '@components/views/InputSheet'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { AppSettings } from '@lib/constants/appSettings'
import { Characters } from '@lib/state/characters'
import { useCharacterImportState } from '@lib/state/characters/importState'
import { useCharacterSortStore } from '@lib/state/characters/sortStore'
import { Logger } from '@lib/state/Logger'
import { getContrastingColor, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

type FloatingDockProps = {
    navigationPending: RefObject<boolean>
    animatedStyle?: ComponentProps<typeof Animated.View>['style']
    hidden?: boolean
}

const FloatingDock: React.FC<FloatingDockProps> = ({
    navigationPending,
    animatedStyle,
    hidden = false,
}) => {
    const { t } = useTranslation()
    const insets = useSafeAreaInsets()
    const router = useRouter()
    const { color, fontSize } = Theme.useTheme()
    const accentForeground = getContrastingColor(color.primary._500)
    const innerActionBackground = withAlpha(color.neutral._300, 0.72)

    const inputRef = useBottomSheetRef()
    const newFolderRef = useBottomSheetRef()

    const isImporting = useCharacterImportState((state) => state.isImporting)
    const selectCharacterCard = Characters.useCharacterState((state) => state.setCard)
    const { showSearch, setShowSearch } = useCharacterSortStore(
        useShallow((state) => ({
            showSearch: state.showSearch,
            setShowSearch: state.setShowSearch,
        }))
    )
    const [useTagHider, setUseTagHider] = useMMKVBoolean(AppSettings.UseTagHider)

    const createSpring = useSpringPress()
    const importSpring = useSpringPress(isImporting)
    const folderSpring = useSpringPress()
    const searchSpring = useSpringPress()

    const handleCreateCharacter = async (text: string) => {
        if (!text) {
            Logger.errorToast(t('character.list.errors.nameEmpty', 'Name Cannot Be Empty!'))
            return
        }
        if (navigationPending.current) return
        navigationPending.current = true
        try {
            const currentFolderId = useCharacterSortStore.getState().currentFolderId
            const id = await Characters.db.create.blankCard(
                text,
                typeof currentFolderId === 'number' ? { folderId: currentFolderId } : undefined
            )
            selectCharacterCard(id)
            router.push('/characterEditor')
        } finally {
            navigationPending.current = false
        }
    }

    const handleCreateFolder = async (name: string) => {
        if (!name.trim()) {
            Logger.errorToast(
                t('character.folders.errors.nameEmpty', 'Folder name cannot be empty')
            )
            return
        }
        await Characters.db.folders.create(name.trim())
        Logger.info(
            t('character.folders.created', {
                name: name.trim(),
                defaultValue: 'Created folder: {{name}}',
            })
        )
    }

    const handleImportCharacter = async () => {
        try {
            const currentFolderId = useCharacterSortStore.getState().currentFolderId
            await Characters.actions.importCards(
                typeof currentFolderId === 'number' ? { folderId: currentFolderId } : undefined
            )
        } catch (error) {
            Logger.errorToast(
                t('character.editor.errors.createFailed', 'Failed to create character'),
                error
            )
        }
    }

    return (
        <>
            <InputSheet
                ref={inputRef}
                title={t('character.list.actions.createNewCharacter', 'Create New Character')}
                onConfirm={handleCreateCharacter}
                verifyText={(text) =>
                    text.length === 0
                        ? t('character.list.errors.nameCannotBeEmpty', 'Name cannot be empty')
                        : ''
                }
                placeholder={t('common.labels.name', 'Name')}
                autoFocus
                confirmLabel={t('common.actions.create', 'Create')}
            />

            <InputSheet
                ref={newFolderRef}
                title={t('character.folders.actions.createFolder', 'Create Folder')}
                onConfirm={handleCreateFolder}
                verifyText={(text) =>
                    text.trim().length === 0
                        ? t('character.folders.errors.nameEmpty', 'Folder name cannot be empty')
                        : ''
                }
                placeholder={t('character.folders.namePlaceholder', 'Folder name…')}
                autoFocus
                confirmLabel={t('common.actions.create', 'Create')}
            />

            <Animated.View
                pointerEvents={hidden ? 'none' : 'box-none'}
                accessibilityElementsHidden={hidden}
                importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
                style={[
                    styles.dockWrapper,
                    { bottom: insets.bottom + 12 },
                    animatedStyle,
                    hidden && !animatedStyle && styles.hidden,
                ]}>
                {/* Left Pill Container: Create Character (accent), Import Character, Create Folder */}
                <GuideTarget id="main.import" style={styles.leftGuideWrapper}>
                    <GlassSurface borderRadius={999} style={styles.leftPill}>
                        <AnimatedPressable
                            accessibilityRole="button"
                            accessibilityLabel={t(
                                'character.list.actions.createCharacter',
                                'Create Character'
                            )}
                            onPressIn={createSpring.onPressIn}
                            onPressOut={createSpring.onPressOut}
                            onPress={() => {
                                triggerSelectionHaptic()
                                inputRef.current?.open()
                            }}
                            style={[
                                styles.primaryActionButton,
                                { backgroundColor: color.primary._500 },
                                createSpring.animatedStyle,
                            ]}>
                            <AntDesign name="user-add" size={18} color={accentForeground} />
                            <Text
                                numberOfLines={1}
                                style={[
                                    styles.primaryActionText,
                                    { color: accentForeground, fontSize: fontSize.m },
                                ]}>
                                {t('common.actions.create', 'Create')}
                            </Text>
                        </AnimatedPressable>

                        <AnimatedPressable
                            accessibilityRole="button"
                            accessibilityLabel={t(
                                'character.list.actions.importFromFile',
                                'Import From File'
                            )}
                            disabled={isImporting}
                            onPressIn={importSpring.onPressIn}
                            onPressOut={importSpring.onPressOut}
                            onPress={() => {
                                triggerSelectionHaptic()
                                void handleImportCharacter()
                            }}
                            style={[
                                styles.iconCircleButton,
                                {
                                    backgroundColor: innerActionBackground,
                                    opacity: isImporting ? 0.5 : 1,
                                },
                                importSpring.animatedStyle,
                            ]}>
                            <AntDesign name="download" size={18} color={color.text._100} />
                        </AnimatedPressable>

                        <AnimatedPressable
                            accessibilityRole="button"
                            accessibilityLabel={t(
                                'character.folders.actions.createFolder',
                                'Create Folder'
                            )}
                            onPressIn={folderSpring.onPressIn}
                            onPressOut={folderSpring.onPressOut}
                            onPress={() => {
                                triggerSelectionHaptic()
                                newFolderRef.current?.open()
                            }}
                            style={[
                                styles.iconCircleButton,
                                { backgroundColor: innerActionBackground },
                                folderSpring.animatedStyle,
                            ]}>
                            <AntDesign name="folder-add" size={18} color={color.text._100} />
                        </AnimatedPressable>
                    </GlassSurface>
                </GuideTarget>

                {/* Right Detached Circle Button: Search */}
                <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.actions.search', 'Search')}
                    delayLongPress={5000}
                    onPressIn={searchSpring.onPressIn}
                    onPressOut={searchSpring.onPressOut}
                    onPress={() => {
                        triggerSelectionHaptic()
                        setShowSearch(!showSearch)
                    }}
                    onLongPress={() => {
                        setUseTagHider(!useTagHider)
                        Logger.infoToast(
                            t(
                                !useTagHider
                                    ? 'character.list.messages.hiderEnabled'
                                    : 'character.list.messages.hiderDisabled'
                            )
                        )
                    }}
                    style={searchSpring.animatedStyle}>
                    <GlassSurface
                        borderRadius={999}
                        fillColor={showSearch ? color.primary._500 : undefined}
                        alpha={showSearch ? 0.94 : 0.8}
                        style={styles.searchCircleButton}>
                        <AntDesign
                            name={showSearch ? 'close' : 'search'}
                            size={20}
                            color={showSearch ? accentForeground : color.text._100}
                        />
                    </GlassSurface>
                </AnimatedPressable>
            </Animated.View>
        </>
    )
}

export default FloatingDock

const styles = StyleSheet.create({
    dockWrapper: {
        position: 'absolute',
        left: 16,
        right: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        columnGap: 12,
        zIndex: 50,
    },
    leftGuideWrapper: {
        flexShrink: 1,
    },
    leftPill: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 6,
        padding: 6,
    },
    primaryActionButton: {
        height: 42,
        borderRadius: 999,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 6,
        flexShrink: 1,
    },
    primaryActionText: {
        fontWeight: '600',
        flexShrink: 1,
    },
    iconCircleButton: {
        width: 42,
        height: 42,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
    },
    searchCircleButton: {
        width: 54,
        height: 54,
        alignItems: 'center',
        justifyContent: 'center',
    },
    hidden: {
        opacity: 0,
    },
})
