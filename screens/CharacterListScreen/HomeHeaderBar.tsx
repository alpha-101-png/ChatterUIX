import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import GuideTarget from '@components/guides/GuideTarget'
import Drawer from '@components/views/Drawer'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Characters } from '@lib/state/characters'
import { useCharacterSortStore } from '@lib/state/characters/sortStore'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const HomeHeaderBar: React.FC = () => {
    const { t } = useTranslation()
    const insets = useSafeAreaInsets()
    const { color, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const searchInputRef = useRef<TextInput>(null)

    const { showSearch, setShowSearch, textFilter, setTextFilter, currentFolderId } =
        useCharacterSortStore(
            useShallow((state) => ({
                showSearch: state.showSearch,
                setShowSearch: state.setShowSearch,
                textFilter: state.textFilter,
                setTextFilter: state.setTextFilter,
                currentFolderId: state.currentFolderId,
            }))
        )

    const { data: folderData } = useLiveQueryAsync(Characters.db.folders.liveList(), {
        key: ['folder-list-header-title'],
        watch: [{ table: 'character_folders' }],
    })

    const currentFolder =
        typeof currentFolderId === 'number'
            ? (folderData.find((f) => f.id === currentFolderId) ?? null)
            : null

    const headerTitle =
        currentFolderId === undefined
            ? t('character.folders.folders', 'Folders')
            : currentFolderId === null
              ? t('character.folders.ungrouped', 'Ungrouped')
              : (currentFolder?.name ?? t('character.folders.folders', 'Folders'))

    useEffect(() => {
        if (!showSearch) return
        const timer = setTimeout(() => {
            searchInputRef.current?.focus()
        }, 60)
        return () => clearTimeout(timer)
    }, [showSearch])

    useFocusEffect(
        useCallback(() => {
            if (!showSearch) return
            const handler = BackHandler.addEventListener('hardwareBackPress', () => {
                setTextFilter('')
                setShowSearch(false)
                return true
            })
            return () => handler.remove()
        }, [setShowSearch, setTextFilter, showSearch])
    )

    const handleClearText = () => {
        triggerSelectionHaptic()
        setTextFilter('')
        searchInputRef.current?.focus()
    }

    const handleDismissSearch = () => {
        triggerSelectionHaptic()
        setTextFilter('')
        setShowSearch(false)
    }

    return (
        <View
            style={[
                styles.wrapper,
                {
                    paddingTop: insets.top,
                    backgroundColor: color.neutral._100,
                },
            ]}>
            <View style={styles.bar}>
                <GuideTarget id="main.menu">
                    <Drawer.Button drawerID={Drawer.ID.SETTINGS} openIcon="menu" />
                </GuideTarget>

                {showSearch ? (
                    <Animated.View
                        entering={FadeIn.duration(160)}
                        exiting={FadeOut.duration(120)}
                        layout={LinearTransition.duration(180)}
                        style={styles.searchRow}>
                        <View
                            style={[
                                styles.searchField,
                                {
                                    backgroundColor: color.neutral._200,
                                    borderColor: hairlineColor,
                                },
                            ]}>
                            <AntDesign name="search" size={16} color={color.text._400} />
                            <TextInput
                                ref={searchInputRef}
                                value={textFilter}
                                onChangeText={setTextFilter}
                                placeholder={t('character.list.search.byName', 'Search By Name')}
                                placeholderTextColor={color.text._500}
                                returnKeyType="search"
                                autoCorrect={false}
                                style={[
                                    styles.searchInput,
                                    {
                                        color: color.text._100,
                                        fontSize: fontSize.m,
                                    },
                                ]}
                            />
                            {textFilter.length > 0 && (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t('common.actions.clear', 'Clear')}
                                    hitSlop={8}
                                    onPress={handleClearText}
                                    style={({ pressed }) => pressed && styles.pressed}>
                                    <AntDesign
                                        name="close-circle"
                                        size={16}
                                        color={color.text._400}
                                    />
                                </Pressable>
                            )}
                        </View>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('common.actions.close', 'Close')}
                            hitSlop={8}
                            onPress={handleDismissSearch}
                            style={({ pressed }) => [
                                styles.dismissButton,
                                {
                                    backgroundColor: color.neutral._200,
                                    borderColor: hairlineColor,
                                },
                                pressed && styles.pressed,
                            ]}>
                            <AntDesign name="close" size={16} color={color.text._200} />
                        </Pressable>
                    </Animated.View>
                ) : (
                    <Animated.View
                        entering={FadeIn.duration(140)}
                        exiting={FadeOut.duration(100)}
                        style={styles.titleContainer}>
                        <Text
                            numberOfLines={1}
                            ellipsizeMode="tail"
                            style={[
                                styles.title,
                                {
                                    color: color.text._100,
                                    fontSize: fontSize.xl,
                                },
                            ]}>
                            {headerTitle}
                        </Text>
                    </Animated.View>
                )}
            </View>
        </View>
    )
}

export default HomeHeaderBar

const styles = StyleSheet.create({
    wrapper: {
        width: '100%',
    },
    bar: {
        height: 54,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 12,
    },
    titleContainer: {
        flex: 1,
        justifyContent: 'center',
    },
    title: {
        fontWeight: '600',
    },
    searchRow: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 8,
    },
    searchField: {
        flex: 1,
        height: 40,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 8,
    },
    searchInput: {
        flex: 1,
        paddingVertical: 0,
    },
    dismissButton: {
        width: 38,
        height: 38,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pressed: {
        opacity: 0.7,
    },
})
