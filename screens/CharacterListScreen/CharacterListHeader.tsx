import AntDesign from '@react-native-vector-icons/ant-design/static'
import { count, eq, notInArray } from 'drizzle-orm'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated, { LinearTransition } from 'react-native-reanimated'
import { useShallow } from 'zustand/react/shallow'

import ListEditorSheet from '@components/input/ListEditorSheet'
import Alert from '@components/views/Alert'
import { useBottomSheetRef } from '@components/views/BottomSheet'
import ContextMenu from '@components/views/ContextMenu'
import InputSheet from '@components/views/InputSheet'
import { db } from '@db/db'
import { characterTags, tags } from '@db/schema'
import { AppSettings } from '@lib/constants/appSettings'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Characters } from '@lib/state/characters'
import { useCharacterSortStore } from '@lib/state/characters/sortStore'
import { Logger } from '@lib/state/Logger'
import { TagHider } from '@lib/state/TagHider'
import { getContrastingColor, getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

import FolderManagerSheet from './FolderManagerSheet'
import SortButton from './SortButton'

type CharacterListHeaderProps = {
    resultLength: number
}

const CharacterListHeader: React.FC<CharacterListHeaderProps> = ({ resultLength }) => {
    const { t } = useTranslation()
    const { color, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const activeChipForeground = getContrastingColor(color.primary._500)

    const folderManagerRef = useBottomSheetRef()
    const renameRef = useBottomSheetRef()
    const [editingFolder, setEditingFolder] = useState<{ id: number; name: string } | null>(null)

    const { textFilter, setTextFilter, tagFilter, setTagFilter, currentFolderId, setCurrentFolder } =
        useCharacterSortStore(
            useShallow((state) => ({
                textFilter: state.textFilter,
                setTextFilter: state.setTextFilter,
                tagFilter: state.tagFilter,
                setTagFilter: state.setTagFilter,
                currentFolderId: state.currentFolderId,
                setCurrentFolder: state.setCurrentFolder,
            }))
        )

    const [showTags, setShowTags] = useMMKVBoolean(AppSettings.ShowTags)
    const hiddenTags = TagHider.useHiddenTags()

    const { data: folderData } = useLiveQueryAsync(Characters.db.folders.liveList(), {
        key: ['folder-list-header'],
        watch: [{ table: 'character_folders' }, { table: 'character_folder_members' }],
    })

    const { data: visibleTags } = useLiveQueryAsync(
        db
            .select({
                tag: tags.tag,
                tagCount: count(characterTags.tag_id),
            })
            .from(tags)
            .leftJoin(characterTags, eq(characterTags.tag_id, tags.id))
            .groupBy(tags.tag)
            .where(notInArray(tags.tag, hiddenTags)),
        {
            key: ['visible-tags', hiddenTags],
            watch: [{ table: 'tags' }, { table: 'character_tags' }],
        }
    )

    useEffect(() => {
        if (editingFolder) {
            renameRef.current?.open()
        }
    }, [editingFolder, renameRef])

    const isRoot = currentFolderId === undefined
    const isUngrouped = currentFolderId === null
    const hasActiveFilter = Boolean(textFilter.trim() || tagFilter.length > 0)

    const handleTogglePinFolder = async (folderId: number, isPinned: boolean) => {
        await Characters.db.folders.setPinned(folderId, !isPinned)
    }

    const handleConfirmRenameFolder = async (name: string) => {
        if (!editingFolder) return
        const trimmed = name.trim()
        if (!trimmed) return
        await Characters.db.folders.rename(editingFolder.id, trimmed)
        Logger.info(
            t('character.folders.manager.renamed', {
                name: trimmed,
                defaultValue: 'Renamed folder to {{name}}',
            })
        )
    }

    const handleDeleteFolder = (folder: { id: number; name: string }) => {
        Alert.alert({
            title: t('character.folders.manager.deleteTitle', 'Delete Folder'),
            description: t('character.folders.manager.deleteDescription', {
                name: folder.name,
                defaultValue:
                    "Are you sure you want to delete the folder '{{name}}'? Characters inside will become ungrouped.",
            }),
            buttons: [
                { label: t('common.actions.cancel', 'Cancel') },
                {
                    label: t('common.actions.delete', 'Delete'),
                    type: 'warning',
                    onPress: async () => {
                        if (useCharacterSortStore.getState().currentFolderId === folder.id) {
                            setCurrentFolder(undefined)
                        }
                        await Characters.db.folders.remove(folder.id)
                        Logger.info(
                            t('character.folders.manager.deleted', {
                                name: folder.name,
                                defaultValue: 'Deleted folder: {{name}}',
                            })
                        )
                    },
                },
            ],
        })
    }

    const tagSuggestions = [...visibleTags]
        .sort((a, b) => b.tagCount - a.tagCount)
        .map((item) => item.tag)

    return (
        <>
            <Animated.View layout={LinearTransition.duration(180)}>
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterRow}>
                    {/* Root Folders chip */}
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            if (!isRoot) triggerSelectionHaptic()
                            setCurrentFolder(undefined)
                        }}
                        style={({ pressed }) => [
                            styles.chip,
                            {
                                backgroundColor: isRoot ? color.primary._500 : color.neutral._200,
                                borderColor: isRoot ? color.primary._500 : hairlineColor,
                            },
                            pressed && styles.pressed,
                        ]}>
                        <Text
                            style={[
                                styles.chipText,
                                {
                                    fontSize: fontSize.s,
                                    color: isRoot ? activeChipForeground : color.text._300,
                                },
                            ]}
                            numberOfLines={1}>
                            {t('character.folders.folders', 'Folders')}
                        </Text>
                    </Pressable>

                    {/* Custom folder chips (tap to enter, long-press to manage) */}
                    {folderData.map((folder) => {
                        const isActive = currentFolderId === folder.id
                        const chipForeground = isActive ? activeChipForeground : color.text._300
                        return (
                            <ContextMenu key={folder.id} placement="bottom">
                                <ContextMenu.Trigger
                                    longPress
                                    delayLongPress={300}
                                    onPress={() => {
                                        triggerSelectionHaptic()
                                        setCurrentFolder(folder.id)
                                    }}>
                                    <View
                                        pointerEvents="none"
                                        style={[
                                            styles.chip,
                                            {
                                                backgroundColor: isActive
                                                    ? color.primary._500
                                                    : color.neutral._200,
                                                borderColor: isActive
                                                    ? color.primary._500
                                                    : hairlineColor,
                                            },
                                        ]}>
                                        {folder.isPinned && (
                                            <AntDesign
                                                name="pushpin"
                                                size={11}
                                                color={
                                                    isActive
                                                        ? activeChipForeground
                                                        : color.primary._500
                                                }
                                            />
                                        )}
                                        <Text
                                            style={[
                                                styles.chipText,
                                                {
                                                    fontSize: fontSize.s,
                                                    color: chipForeground,
                                                },
                                            ]}
                                            numberOfLines={1}>
                                            {folder.name}
                                        </Text>
                                    </View>
                                </ContextMenu.Trigger>
                                <ContextMenu.Body>
                                    <ContextMenu.Button
                                        label={
                                            folder.isPinned
                                                ? t('character.folders.actions.unpin', 'Unpin')
                                                : t('character.folders.actions.pin', 'Pin')
                                        }
                                        icon="pushpin"
                                        closeOnPress={false}
                                        onPress={(close) => {
                                            close()
                                            void handleTogglePinFolder(folder.id, folder.isPinned)
                                        }}
                                    />
                                    <ContextMenu.Button
                                        label={t('character.folders.actions.rename', 'Rename')}
                                        icon="edit"
                                        closeOnPress={false}
                                        onPress={(close) => {
                                            close()
                                            setEditingFolder({ id: folder.id, name: folder.name })
                                        }}
                                    />
                                    <ContextMenu.Button
                                        label={t('character.folders.actions.delete', 'Delete')}
                                        icon="delete"
                                        variant="warning"
                                        closeOnPress={false}
                                        onPress={(close) => {
                                            close()
                                            handleDeleteFolder(folder)
                                        }}
                                    />
                                </ContextMenu.Body>
                            </ContextMenu>
                        )
                    })}

                    {/* Ungrouped folder chip */}
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            if (!isUngrouped) triggerSelectionHaptic()
                            setCurrentFolder(null)
                        }}
                        style={({ pressed }) => [
                            styles.chip,
                            {
                                backgroundColor: isUngrouped
                                    ? color.primary._500
                                    : color.neutral._200,
                                borderColor: isUngrouped ? color.primary._500 : hairlineColor,
                            },
                            pressed && styles.pressed,
                        ]}>
                        <Text
                            style={[
                                styles.chipText,
                                {
                                    fontSize: fontSize.s,
                                    color: isUngrouped ? activeChipForeground : color.text._300,
                                },
                            ]}
                            numberOfLines={1}>
                            {t('character.folders.ungrouped', 'Ungrouped')}
                        </Text>
                    </Pressable>

                    {/* Trailing manage folders chip */}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('character.folders.manager.title', 'Manage Folders')}
                        onPress={() => {
                            triggerSelectionHaptic()
                            folderManagerRef.current?.open()
                        }}
                        style={({ pressed }) => [
                            styles.chip,
                            {
                                backgroundColor: color.neutral._200,
                                borderColor: hairlineColor,
                            },
                            pressed && styles.pressed,
                        ]}>
                        <AntDesign name="folder" size={13} color={color.text._400} />
                        <Text
                            style={[
                                styles.chipText,
                                { fontSize: fontSize.s, color: color.text._300 },
                            ]}
                            numberOfLines={1}>
                            {t('character.folders.actions.manage', 'Manage')}
                        </Text>
                    </Pressable>

                    {/* Compact Tags filter chip opening the existing ListEditorSheet modal */}
                    <ListEditorSheet
                        suggestions={tagSuggestions}
                        title={t('character.list.search.byTags', 'Search By Tags')}
                        value={tagFilter}
                        onChangeValue={setTagFilter}
                        keyExtractor={(item) => item}
                        labelExtractor={(item) => item}
                        commitMode="immediate"
                        previewNumber={3}
                        renderTrigger={(open) => {
                            const hasTags = tagFilter.length > 0
                            const tagForeground = hasTags ? activeChipForeground : color.text._200
                            return (
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={t(
                                        'character.list.search.byTags',
                                        'Search By Tags'
                                    )}
                                    onPress={() => {
                                        triggerSelectionHaptic()
                                        open()
                                    }}
                                    onLongPress={() => {
                                        triggerSelectionHaptic()
                                        setShowTags(!showTags)
                                    }}
                                    style={({ pressed }) => [
                                        styles.chip,
                                        {
                                            backgroundColor: hasTags
                                                ? color.primary._500
                                                : color.neutral._200,
                                            borderColor: hasTags
                                                ? color.primary._500
                                                : hairlineColor,
                                        },
                                        pressed && styles.pressed,
                                    ]}>
                                    <AntDesign name="tag" size={13} color={tagForeground} />
                                    <Text
                                        style={[
                                            styles.chipText,
                                            { fontSize: fontSize.s, color: tagForeground },
                                        ]}
                                        numberOfLines={1}>
                                        {hasTags
                                            ? `${t('character.list.filters.tags', 'Tags')} (${tagFilter.length})`
                                            : t('character.list.filters.tags', 'Tags')}
                                    </Text>
                                </Pressable>
                            )
                        }}
                    />

                    {/* Compact Sort toggle */}
                    <SortButton />
                </ScrollView>

                {hasActiveFilter && (
                    <View style={styles.resultsBar}>
                        <Text style={[styles.resultsText, { color: color.text._400 }]}>
                            {t('common.labels.results', 'Results')}: {resultLength}
                        </Text>
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                                triggerSelectionHaptic()
                                setTextFilter('')
                                setTagFilter([])
                            }}
                            style={({ pressed }) => pressed && styles.pressed}>
                            <Text style={[styles.clearText, { color: color.primary._600 }]}>
                                {t('common.actions.clear', 'Clear')}
                            </Text>
                        </Pressable>
                    </View>
                )}
            </Animated.View>

            <FolderManagerSheet ref={folderManagerRef} />

            <InputSheet
                ref={renameRef}
                title={t('character.folders.manager.renameTitle', 'Rename Folder')}
                placeholder={t('character.folders.manager.renamePlaceholder', 'New folder name…')}
                defaultValue={editingFolder?.name ?? ''}
                inputKey={editingFolder?.id}
                autoFocus
                confirmLabel={t('common.actions.save', 'Save')}
                verifyText={(text) =>
                    text.trim().length === 0
                        ? t('character.folders.errors.nameEmpty', 'Folder name cannot be empty')
                        : ''
                }
                onConfirm={handleConfirmRenameFolder}
                onClose={() => setEditingFolder(null)}
                bodyContainerStyle={{ paddingTop: 16 }}
            />
        </>
    )
}

export default CharacterListHeader

const styles = StyleSheet.create({
    filterRow: {
        paddingHorizontal: 16,
        paddingTop: 4,
        paddingBottom: 10,
        columnGap: 8,
        alignItems: 'center',
    },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 6,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        maxWidth: 180,
    },
    chipText: {
        fontWeight: '500',
        flexShrink: 1,
    },
    resultsBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingBottom: 6,
    },
    resultsText: {
        fontSize: 12,
    },
    clearText: {
        fontSize: 12,
        fontWeight: '600',
    },
    pressed: {
        opacity: 0.7,
    },
})
