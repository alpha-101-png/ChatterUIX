import AntDesign from '@react-native-vector-icons/ant-design/static'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import { useShallow } from 'zustand/react/shallow'

import Avatar from '@components/views/Avatar'
import { AppSettings } from '@lib/constants/appSettings'
import { Characters, CharacterCardSummary } from '@lib/state/characters'
import { useSelectionStore } from '@lib/state/characters/selectionStore'
import { useCharacterSortStore } from '@lib/state/characters/sortStore'
import { Theme } from '@lib/theme/ThemeManager'
import { getCardCatchlightStyle, getSurfaceHairlineColor, withAlpha } from '@lib/theme/contrast'
import { getFriendlyTimeStamp } from '@lib/utils/Time'

import CharacterActionsMenu from './CharacterActionsMenu'
import CharacterListingTags from './CharacterListingTags'

/**
 * Strips a redundant leading `<character.name>:` speaker prefix from card previews
 * while leaving messages from other speakers or labels like `"Note: ..."` untouched.
 */
export const stripRedundantSpeakerPrefix = (
    preview: string,
    characterName?: string | null
): string => {
    const trimmedName = characterName?.trim()
    if (!trimmedName) return preview
    const trimmedPreview = preview.trimStart()
    if (trimmedPreview.length <= trimmedName.length + 1) return preview
    if (trimmedPreview.slice(0, trimmedName.length).toLowerCase() !== trimmedName.toLowerCase()) {
        return preview
    }
    if (trimmedPreview[trimmedName.length] !== ':') return preview
    const remainder = trimmedPreview.slice(trimmedName.length + 1).trimStart()
    return remainder.length > 0 ? remainder : preview
}

export const formatCharacterPreview = (
    character: Pick<CharacterCardSummary, 'name' | 'latestMessageName' | 'latestSwipeText'>,
    emptyLabel: string
): string => {
    if (character.latestSwipeText === undefined || !character.latestMessageName) return emptyLabel
    const rawPreview = `${character.latestMessageName}:  ${character.latestSwipeText.trim()}`
    return stripRedundantSpeakerPrefix(rawPreview, character.name)
}

type CharacterListingProps = {
    character: CharacterCardSummary
    navigationPending: RefObject<boolean>
    selectionMode?: boolean
    selected?: boolean
    showFolderBadge?: boolean
}

const CharacterListing: React.FC<CharacterListingProps> = ({
    character,
    navigationPending,
    selectionMode,
    selected,
    showFolderBadge = false,
}) => {
    const { t } = useTranslation()
    const [showTags] = useMMKVBoolean(AppSettings.ShowTags)
    const { setTagFilter, tagFilter } = useCharacterSortStore(
        useShallow((state) => ({
            setTagFilter: state.setTagFilter,
            tagFilter: state.tagFilter,
        }))
    )
    const styles = useStyles()
    const { color } = Theme.useTheme()
    const storeSelectionMode = useSelectionStore((state) => state.selectionMode)
    const storeSelected = useSelectionStore((state) => state.selectedIds.includes(character.id))
    const isSelectionMode = selectionMode ?? storeSelectionMode
    const isSelected = isSelectionMode && (selected ?? storeSelected)

    const getPreviewText = () =>
        formatCharacterPreview(character, t('character.list.emptyStates.noMessages'))

    return (
        <View style={{ rowGap: 6 }}>
            <View
                style={[
                    styles.cardContainer,
                    isSelected && {
                        borderWidth: 1.5,
                        borderTopWidth: 1.5,
                        borderColor: color.primary._500,
                        borderTopColor: color.primary._500,
                        backgroundColor: withAlpha(color.primary._500, 0.12),
                    },
                ]}>
                <CharacterActionsMenu character={character} navigationPending={navigationPending}>
                    <View style={styles.longButtonContainer}>
                        {/* Selection checkbox */}
                        {isSelectionMode && (
                            <View style={styles.checkboxContainer}>
                                <AntDesign
                                    name={isSelected ? 'check-square' : 'border'}
                                    size={20}
                                    color={isSelected ? color.primary._500 : color.text._400}
                                />
                            </View>
                        )}

                        <Avatar
                            targetImage={Characters.getCardImageUri(character.image_id)}
                            style={styles.avatar}
                        />

                        <View style={styles.contentColumn}>
                            <View style={styles.headerRow}>
                                <View style={styles.nameRow}>
                                    <Text style={styles.nametag} numberOfLines={2}>
                                        {character.name}
                                    </Text>
                                    {character.isPinned && (
                                        <AntDesign
                                            name="pushpin"
                                            size={13}
                                            color={color.primary._500}
                                        />
                                    )}
                                </View>
                                <Text style={styles.timestamp}>
                                    {getFriendlyTimeStamp(character.last_modified)}
                                </Text>
                            </View>
                            <Text numberOfLines={1} ellipsizeMode="tail" style={styles.previewText}>
                                {getPreviewText()}
                            </Text>
                            {showFolderBadge && (
                                <View style={styles.folderBadgeRow}>
                                    <View style={styles.folderBadge}>
                                        <AntDesign
                                            name="folder"
                                            size={11}
                                            color={
                                                character.folderId
                                                    ? color.primary._500
                                                    : color.text._400
                                            }
                                        />
                                        <Text style={styles.folderBadgeText} numberOfLines={1}>
                                            {character.folderName ??
                                                t('character.folders.ungrouped', 'Ungrouped')}
                                        </Text>
                                    </View>
                                </View>
                            )}
                        </View>
                    </View>
                </CharacterActionsMenu>
            </View>
            <CharacterListingTags
                tags={character.tags}
                showTags={showTags!}
                onPress={(tag: string) => {
                    if (tagFilter.includes(tag)) return
                    setTagFilter([...tagFilter, tag])
                }}
            />
        </View>
    )
}

export default CharacterListing

const useStyles = () => {
    const { color, spacing, borderRadius, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const catchlightStyle = getCardCatchlightStyle(color)

    return StyleSheet.create({
        cardContainer: {
            backgroundColor: color.neutral._200,
            borderRadius: borderRadius.l,
            ...catchlightStyle,
        },

        longButtonContainer: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: spacing.l,
            paddingLeft: spacing.l,
            paddingRight: spacing.s,
        },

        contentColumn: {
            flex: 1,
            paddingLeft: 12,
        },

        avatar: {
            width: 48,
            height: 48,
            borderRadius: borderRadius.l,
            backgroundColor: color.neutral._300,
            borderColor: hairlineColor,
            borderWidth: StyleSheet.hairlineWidth,
        },

        headerRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            columnGap: 8,
        },

        nameRow: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 6,
        },

        nametag: {
            flexShrink: 1,
            fontSize: fontSize.l,
            fontWeight: '600',
            color: color.text._100,
        },

        timestamp: {
            fontSize: fontSize.s,
            color: color.text._400,
        },

        previewText: {
            marginTop: spacing.s,
            color: color.text._400,
        },

        folderBadgeRow: {
            flexDirection: 'row',
            marginTop: spacing.sm,
        },

        folderBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.s,
            backgroundColor: color.neutral._300,
            borderRadius: borderRadius.xl,
            paddingHorizontal: spacing.m,
            paddingVertical: spacing.xs,
            maxWidth: '100%',
        },

        folderBadgeText: {
            flexShrink: 1,
            fontSize: fontSize.s,
            fontWeight: '500',
            color: color.text._300,
        },

        checkboxContainer: {
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 10,
        },
    })
}
