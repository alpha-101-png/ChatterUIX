import { useTranslation } from 'react-i18next'
import {
    FlatList,
    Modal,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native'

import ThemedIcon from '@components/icons/ThemedIcon'
import Avatar from '@components/views/Avatar'
import FadeBackrop from '@components/views/FadeBackdrop'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Characters } from '@lib/state/characters'
import { useLorebookAssignedCharacterIds } from '@lib/state/lorebooks'
import {
    getCardCatchlightStyle,
    getSurfaceHairlineColor,
    isLightTheme,
    withAlpha,
} from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

type AssignedCharacterRow = {
    id: number
    name: string
    image_id: number | null
}

export type LorebookCharactersModalProps = {
    visible: boolean
    onClose: () => void
    lorebookId?: number
    lorebookName?: string
}

const LorebookCharactersModal: React.FC<LorebookCharactersModalProps> = ({
    visible,
    onClose,
    lorebookId,
    lorebookName,
}) => {
    const { t } = useTranslation()
    const { color, borderRadius, fontSize, spacing } = Theme.useTheme()
    const light = isLightTheme(color)
    const hairline = getSurfaceHairlineColor(color)
    const catchlight = getCardCatchlightStyle(color)
    const chatFontFamily = useChatFontFamily()
    const fontStyle = chatFontFamily ? { fontFamily: chatFontFamily } : undefined

    const characterIds = useLorebookAssignedCharacterIds(lorebookId)
    const shouldQuery = visible && lorebookId !== undefined && characterIds.length > 0

    const { data: queriedCharacters } = useLiveQueryAsync(
        Characters.db.live.cardsByIds(characterIds),
        {
            key: ['lorebook-assigned-characters', lorebookId, characterIds],
            watch: [{ table: 'characters' }],
            enabled: shouldQuery,
            keepPreviousData: false,
        }
    )

    const characters: AssignedCharacterRow[] = shouldQuery ? (queriedCharacters ?? []) : []

    const renderItem = ({ item }: { item: AssignedCharacterRow }) => {
        const avatarUri =
            typeof item.image_id === 'number' && item.image_id > 0
                ? Characters.getCardImageUri(item.image_id)
                : ''
        return (
            <View
                style={[
                    styles.row,
                    {
                        borderRadius: borderRadius.l,
                        borderColor: hairline,
                        backgroundColor: withAlpha(color.neutral._100, light ? 0.9 : 0.65),
                    },
                ]}>
                <Avatar targetImage={avatarUri} style={[styles.avatar, { borderColor: hairline }]} />
                <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={[
                        styles.rowTitle,
                        { color: color.text._100, fontSize: fontSize.m },
                        fontStyle,
                    ]}>
                    {item.name}
                </Text>
            </View>
        )
    }

    const renderEmpty = () => (
        <View style={styles.emptyState}>
            <ThemedIcon iconName="user" size={24} color={color.text._500} />
            <Text
                style={[
                    styles.emptyText,
                    { color: color.text._400, fontSize: fontSize.s },
                    fontStyle,
                ]}>
                {t('lorebook.assignedCharacters.empty', 'No characters found.')}
            </Text>
        </View>
    )

    const countLabel = t('lorebook.usage.charCount', {
        count: characters.length,
        defaultValue: characters.length === 1 ? '{{count}} char' : '{{count}} chars',
    })

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={onClose}>
            <FadeBackrop handleOverlayClick={onClose} />
            <View pointerEvents="box-none" style={styles.overlay}>
                <View
                    style={[
                        styles.card,
                        catchlight,
                        {
                            backgroundColor: color.neutral._200,
                            borderRadius: borderRadius.xl,
                            padding: spacing.xl,
                            rowGap: spacing.m,
                        },
                    ]}>
                    <View style={styles.header}>
                        <View style={styles.headerTitleGroup}>
                            <View
                                style={[
                                    styles.headerIcon,
                                    {
                                        backgroundColor: withAlpha(
                                            color.primary._500,
                                            light ? 0.14 : 0.2
                                        ),
                                        borderColor: withAlpha(color.primary._500, 0.35),
                                    },
                                ]}>
                                <ThemedIcon iconName="book" size={16} color={color.primary._500} />
                            </View>
                            <View style={styles.headerText}>
                                <Text
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                    style={[
                                        styles.title,
                                        { color: color.text._100, fontSize: fontSize.l },
                                        fontStyle,
                                    ]}>
                                    {lorebookName?.trim() ||
                                        t(
                                            'lorebook.assignedCharacters.title',
                                            'Assigned Characters'
                                        )}
                                </Text>
                                <View style={styles.subtitleRow}>
                                    <Text
                                        style={[
                                            styles.subtitle,
                                            { color: color.text._400, fontSize: fontSize.s },
                                            fontStyle,
                                        ]}>
                                        {t(
                                            'lorebook.assignedCharacters.title',
                                            'Assigned Characters'
                                        )}
                                    </Text>
                                    <View
                                        style={[
                                            styles.countBadge,
                                            {
                                                backgroundColor:
                                                    characters.length > 0
                                                        ? withAlpha(
                                                              color.primary._500,
                                                              light ? 0.14 : 0.2
                                                          )
                                                        : withAlpha(
                                                              color.neutral._300,
                                                              light ? 0.72 : 0.65
                                                          ),
                                                borderColor:
                                                    characters.length > 0
                                                        ? withAlpha(color.primary._500, 0.35)
                                                        : hairline,
                                            },
                                        ]}>
                                        <Text
                                            style={[
                                                styles.countBadgeText,
                                                {
                                                    color:
                                                        characters.length > 0
                                                            ? color.primary._500
                                                            : color.text._400,
                                                },
                                                fontStyle,
                                            ]}>
                                            {countLabel}
                                        </Text>
                                    </View>
                                </View>
                            </View>
                        </View>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={t('common.actions.close')}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={() => {
                                triggerSelectionHaptic()
                                onClose()
                            }}
                            style={[
                                styles.closeButton,
                                {
                                    backgroundColor: withAlpha(
                                        color.neutral._300,
                                        light ? 0.7 : 0.6
                                    ),
                                    borderColor: hairline,
                                },
                            ]}>
                            <ThemedIcon iconName="close" size={15} color={color.text._200} />
                        </TouchableOpacity>
                    </View>

                    <FlatList
                        data={characters}
                        keyExtractor={(item) => String(item.id)}
                        renderItem={renderItem}
                        ListEmptyComponent={renderEmpty}
                        showsVerticalScrollIndicator={false}
                        style={styles.list}
                        contentContainerStyle={
                            characters.length === 0 ? styles.emptyListContent : styles.listContent
                        }
                    />
                </View>
            </View>
        </Modal>
    )
}

export default LorebookCharactersModal

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 24,
    },
    card: {
        width: '100%',
        maxWidth: 400,
        maxHeight: '72%',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: 12,
    },
    headerTitleGroup: {
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 10,
    },
    headerIcon: {
        width: 34,
        height: 34,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerText: {
        flex: 1,
        minWidth: 0,
        rowGap: 2,
    },
    title: {
        fontWeight: '600',
    },
    subtitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 8,
    },
    subtitle: {
        fontWeight: '400',
    },
    countBadge: {
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderWidth: StyleSheet.hairlineWidth,
    },
    countBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    closeButton: {
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
    },
    list: {
        flexGrow: 0,
        maxHeight: 320,
    },
    listContent: {
        rowGap: 8,
        paddingVertical: 2,
    },
    emptyListContent: {
        paddingVertical: 24,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderWidth: StyleSheet.hairlineWidth,
    },
    avatar: {
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
    },
    rowTitle: {
        flex: 1,
        minWidth: 0,
        fontWeight: '500',
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
        rowGap: 8,
    },
    emptyText: {
        textAlign: 'center',
        lineHeight: 20,
    },
})
