import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native'

import ThemedIcon from '@components/icons/ThemedIcon'
import FadeBackrop from '@components/views/FadeBackdrop'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import {
    Lorebooks,
    type LorebookWithEntryCount,
    useAttachedLorebookIds,
    useCharacterLorebooksStore,
} from '@lib/state/lorebooks'
import {
    getCardCatchlightStyle,
    getContrastingColor,
    getSurfaceHairlineColor,
    isLightTheme,
    withAlpha,
} from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

export type CharacterLorebookPickerModalProps = {
    visible: boolean
    onClose: () => void
    characterId: number
    characterName?: string
}

const CharacterLorebookPickerModal: React.FC<CharacterLorebookPickerModalProps> = ({
    visible,
    onClose,
    characterId,
    characterName,
}) => {
    const { t } = useTranslation()
    const { color, borderRadius, fontSize, spacing } = Theme.useTheme()
    const light = isLightTheme(color)
    const hairline = getSurfaceHairlineColor(color)
    const catchlight = getCardCatchlightStyle(color)
    const chatFontFamily = useChatFontFamily()
    const fontStyle = chatFontFamily ? { fontFamily: chatFontFamily } : undefined
    const primaryInk = getContrastingColor(color.primary._500)

    const [searchQuery, setSearchQuery] = useState('')
    const attachedIds = useAttachedLorebookIds(characterId)
    const attachedSet = useMemo(() => new Set(attachedIds), [attachedIds])

    const { data: lorebooks } = useLiveQueryAsync(Lorebooks.db.live.lorebookListWithEntryCounts(), {
        key: ['lorebook-picker-list'],
        watch: [{ table: 'lorebooks' }, { table: 'lorebook_entries' }],
        enabled: visible,
    })

    const normalizedQuery = searchQuery.trim().toLocaleLowerCase()
    const filteredLorebooks = useMemo(() => {
        if (!normalizedQuery) return lorebooks
        return lorebooks.filter((item) => item.name.toLocaleLowerCase().includes(normalizedQuery))
    }, [lorebooks, normalizedQuery])

    const handleClose = () => {
        setSearchQuery('')
        onClose()
    }

    const handleToggle = (lorebookId: number) => {
        triggerSelectionHaptic()
        useCharacterLorebooksStore.getState().toggle(characterId, lorebookId)
    }

    const renderItem = ({ item }: { item: LorebookWithEntryCount }) => {
        const selected = attachedSet.has(String(item.id))
        const entryCountLabel = t('lorebook.picker.entryCount', {
            count: item.entryCount,
            defaultValue: item.entryCount === 1 ? '{{count}} entry' : '{{count}} entries',
        })
        return (
            <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={t(
                    selected ? 'lorebook.picker.detachLabel' : 'lorebook.picker.attachLabel',
                    {
                        name: item.name,
                        defaultValue: selected ? 'Detach {{name}}' : 'Attach {{name}}',
                    }
                )}
                onPress={() => handleToggle(item.id)}
                style={({ pressed }) => [
                    styles.row,
                    {
                        borderRadius: borderRadius.l,
                        borderColor: selected ? color.primary._500 : hairline,
                        backgroundColor: selected
                            ? withAlpha(color.primary._500, light ? 0.1 : 0.16)
                            : withAlpha(color.neutral._100, light ? 0.9 : 0.65),
                        opacity: pressed ? 0.78 : 1,
                    },
                ]}>
                <View style={styles.rowTextContainer}>
                    <Text
                        numberOfLines={2}
                        style={[
                            styles.rowTitle,
                            {
                                color: color.text._100,
                                fontSize: fontSize.m,
                            },
                            fontStyle,
                        ]}>
                        {item.name}
                    </Text>
                    <Text
                        style={[
                            styles.rowMeta,
                            {
                                color: selected ? color.primary._500 : color.text._400,
                                fontSize: fontSize.s,
                            },
                            fontStyle,
                        ]}>
                        {entryCountLabel}
                    </Text>
                </View>
                <View
                    style={[
                        styles.checkbox,
                        {
                            borderRadius: 8,
                            backgroundColor: selected
                                ? color.primary._500
                                : withAlpha(color.neutral._300, light ? 0.65 : 0.55),
                            borderColor: selected ? color.primary._500 : hairline,
                        },
                    ]}>
                    {selected && <ThemedIcon iconName="check" size={14} color={primaryInk} />}
                </View>
            </Pressable>
        )
    }

    const renderEmpty = () => {
        const isEmptyLibrary = lorebooks.length === 0
        return (
            <View style={styles.emptyState}>
                <ThemedIcon
                    iconName={isEmptyLibrary ? 'book' : 'search'}
                    size={28}
                    color={color.text._500}
                />
                <Text
                    style={[
                        styles.emptyText,
                        { color: color.text._400, fontSize: fontSize.s },
                        fontStyle,
                    ]}>
                    {isEmptyLibrary
                        ? t(
                              'lorebook.picker.emptyLibrary',
                              'No lorebooks in your library yet. Create or import one in Lorebooks.'
                          )
                        : t('lorebook.picker.emptySearch', 'No lorebooks match your search.')}
                </Text>
            </View>
        )
    }

    const attachedCountLabel = t('lorebook.picker.attachedCount', {
        count: attachedIds.length,
        defaultValue: '{{count}} attached',
    })

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={handleClose}>
            <FadeBackrop handleOverlayClick={handleClose} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                pointerEvents="box-none"
                style={styles.overlay}>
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
                                    style={[
                                        styles.title,
                                        { color: color.text._100, fontSize: fontSize.l },
                                        fontStyle,
                                    ]}>
                                    {characterName?.trim() ||
                                        t('lorebook.picker.title', 'Character Lorebooks')}
                                </Text>
                                <View style={styles.subtitleRow}>
                                    <Text
                                        style={[
                                            styles.subtitle,
                                            { color: color.text._400, fontSize: fontSize.s },
                                            fontStyle,
                                        ]}>
                                        {t('lorebook.title')}
                                    </Text>
                                    <View
                                        style={[
                                            styles.countBadge,
                                            {
                                                backgroundColor:
                                                    attachedIds.length > 0
                                                        ? withAlpha(
                                                              color.primary._500,
                                                              light ? 0.14 : 0.2
                                                          )
                                                        : withAlpha(
                                                              color.neutral._300,
                                                              light ? 0.72 : 0.65
                                                          ),
                                                borderColor:
                                                    attachedIds.length > 0
                                                        ? withAlpha(color.primary._500, 0.35)
                                                        : hairline,
                                            },
                                        ]}>
                                        <Text
                                            style={[
                                                styles.countBadgeText,
                                                {
                                                    color:
                                                        attachedIds.length > 0
                                                            ? color.primary._500
                                                            : color.text._400,
                                                },
                                                fontStyle,
                                            ]}>
                                            {attachedCountLabel}
                                        </Text>
                                    </View>
                                </View>
                            </View>
                        </View>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={t('common.actions.close')}
                            onPress={() => {
                                triggerSelectionHaptic()
                                handleClose()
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

                    <View
                        style={[
                            styles.searchContainer,
                            {
                                backgroundColor: color.neutral._100,
                                borderColor: hairline,
                                borderRadius: borderRadius.l,
                            },
                        ]}>
                        <ThemedIcon iconName="search" size={15} color={color.text._400} />
                        <TextInput
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            placeholder={t(
                                'lorebook.picker.searchPlaceholder',
                                'Search lorebooks...'
                            )}
                            placeholderTextColor={color.text._500}
                            autoCorrect={false}
                            autoCapitalize="none"
                            style={[
                                styles.searchInput,
                                {
                                    color: color.text._100,
                                    fontSize: fontSize.m,
                                },
                                fontStyle,
                            ]}
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={t('common.actions.clear', 'Clear')}
                                onPress={() => {
                                    triggerSelectionHaptic()
                                    setSearchQuery('')
                                }}
                                style={styles.clearButton}>
                                <ThemedIcon
                                    iconName="close-circle"
                                    size={15}
                                    color={color.text._400}
                                />
                            </TouchableOpacity>
                        )}
                    </View>

                    <FlatList
                        data={filteredLorebooks}
                        keyExtractor={(item) => String(item.id)}
                        renderItem={renderItem}
                        ListEmptyComponent={renderEmpty}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        style={styles.list}
                        contentContainerStyle={
                            filteredLorebooks.length === 0
                                ? styles.emptyListContent
                                : styles.listContent
                        }
                    />
                </View>
            </KeyboardAvoidingView>
        </Modal>
    )
}

export default CharacterLorebookPickerModal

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
        maxWidth: 440,
        maxHeight: '82%',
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
    searchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 8,
        paddingHorizontal: 12,
        borderWidth: StyleSheet.hairlineWidth,
        minHeight: 42,
    },
    searchInput: {
        flex: 1,
        minWidth: 0,
        paddingVertical: 8,
    },
    clearButton: {
        padding: 4,
    },
    list: {
        flexGrow: 0,
        maxHeight: 360,
    },
    listContent: {
        rowGap: 8,
        paddingVertical: 2,
    },
    emptyListContent: {
        paddingVertical: 28,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: 12,
        paddingHorizontal: 12,
        paddingVertical: 11,
        borderWidth: 1,
    },
    rowTextContainer: {
        flex: 1,
        minWidth: 0,
        rowGap: 2,
    },
    rowTitle: {
        fontWeight: '500',
    },
    rowMeta: {
        fontVariant: ['tabular-nums'],
    },
    checkbox: {
        width: 22,
        height: 22,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
        rowGap: 10,
    },
    emptyText: {
        textAlign: 'center',
        lineHeight: 20,
    },
})
