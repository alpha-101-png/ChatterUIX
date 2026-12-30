import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { FlatList } from 'react-native-gesture-handler'
import { SafeAreaView } from 'react-native-safe-area-context'

import ActiveLorebookDot from '@components/lorebooks/ActiveLorebookDot'
import LorebookCharactersModal from '@components/lorebooks/LorebookCharactersModal'
import SectionTitle from '@components/text/SectionTitle'
import TText from '@components/text/TText'
import Alert from '@components/views/Alert'
import { useBottomSheetRef } from '@components/views/BottomSheet'
import ContextMenu from '@components/views/ContextMenu'
import HeaderButton from '@components/views/HeaderButton'
import HeaderTitle from '@components/views/HeaderTitle'
import InputSheet from '@components/views/InputSheet'
import ListCard, { ListCardSection } from '@components/views/ListCard'
import { LorebookType } from '@db/schema'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Lorebooks, useActiveLorebooks, useLorebookUsageCount } from '@lib/state/lorebooks'
import { getSurfaceHairlineColor, isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

import { useLorebookInfoState } from './LorebookInfo'
import LorebookPreferenceEditor from './LorebookPreferenceEditor'

const LorebookManagerHeaderButtons = () => {
    const { t } = useTranslation()
    const createLorebookInputRef = useBottomSheetRef()
    return (
        <>
            <InputSheet
                title={t('lorebook.new.title')}
                placeholder={t('lorebook.new.placeholder')}
                ref={createLorebookInputRef}
                onConfirm={(name) => {
                    if (name === '') name = t('lorebook.new.placeholder')
                    Lorebooks.db.mutate.createLorebook(name)
                }}
            />
            <HeaderButton
                headerRight={() => (
                    <ContextMenu>
                        <ContextMenu.Trigger icon="setting" />
                        <ContextMenu.Body>
                            <ContextMenu.Button
                                label={t('lorebook.import')}
                                icon="import"
                                onPress={() => {
                                    Lorebooks.importFromJSON()
                                }}
                            />
                            <ContextMenu.Button
                                label={t('common.actions.create')}
                                icon="edit"
                                onPress={() => {
                                    createLorebookInputRef.current?.open()
                                }}
                            />
                        </ContextMenu.Body>
                    </ContextMenu>
                )}
            />
        </>
    )
}

type LorebookListItemProps = {
    lorebook: LorebookType
    isActive: boolean
    onPressUsage: (lorebook: LorebookType) => void
}

const LorebookListItem: React.FC<LorebookListItemProps> = ({
    lorebook,
    isActive,
    onPressUsage,
}) => {
    const { t } = useTranslation()
    const { color } = Theme.useTheme()
    const light = isLightTheme(color)
    const hairline = getSurfaceHairlineColor(color)
    const usageCount = useLorebookUsageCount(lorebook.id)
    const { setId } = useLorebookInfoState()
    const router = useRouter()
    const rowPress = useSpringPress()

    const handleDeleteLorebook = (id: number, name: string) => {
        Alert.alert({
            title: t('lorebook.delete.title'),
            description: t('lorebook.delete.description', {
                name: name,
            }),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('common.actions.delete'),
                    onPress: () => {
                        Lorebooks.db.mutate.deleteLorebook(id)
                    },
                    type: 'warning',
                },
            ],
        })
    }

    const usageLabel =
        usageCount === 0
            ? t('lorebook.usage.unassigned', 'Unassigned')
            : t('lorebook.usage.charCount', {
                  count: usageCount,
                  defaultValue: usageCount === 1 ? '{{count}} char' : '{{count}} chars',
              })
    const isAssigned = usageCount > 0

    const badgeStyle = [
        styles.usageBadge,
        {
            backgroundColor: isAssigned
                ? withAlpha(color.primary._500, light ? 0.14 : 0.2)
                : withAlpha(color.neutral._300, light ? 0.72 : 0.65),
            borderColor: isAssigned ? withAlpha(color.primary._500, 0.35) : hairline,
        },
    ]

    const badgeText = (
        <Text
            style={[
                styles.usageBadgeText,
                { color: isAssigned ? color.primary._500 : color.text._400 },
            ]}>
            {usageLabel}
        </Text>
    )

    return (
        <ListCard active={false} style={styles.rowCard}>
            {isAssigned ? (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${lorebook.name}: ${usageLabel}`}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    onPress={() => {
                        triggerSelectionHaptic()
                        onPressUsage(lorebook)
                    }}
                    style={({ pressed }) => [badgeStyle, pressed && styles.badgePressed]}>
                    {badgeText}
                </Pressable>
            ) : (
                <View style={badgeStyle}>{badgeText}</View>
            )}

            <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={lorebook.name}
                onPressIn={rowPress.onPressIn}
                onPressOut={rowPress.onPressOut}
                onPress={() => {
                    setId(lorebook.id)
                    router.push('/lorebooks/info')
                }}
                style={[styles.namePressable, rowPress.animatedStyle]}>
                <TText color="100" size={16} numberOfLines={1} style={styles.nameText}>
                    {lorebook.name}
                </TText>
            </AnimatedPressable>

            <ListCardSection style={styles.trailingSection}>
                {isActive && (
                    <ActiveLorebookDot
                        size={8}
                        accessibilityLabel={t(
                            'lorebook.activeInCurrentChat',
                            'Active in current chat'
                        )}
                    />
                )}
                <ContextMenu>
                    <ContextMenu.Trigger iconStyle={styles.menuIcon} icon="edit" />
                    <ContextMenu.Body>
                        <ContextMenu.Button
                            label={t('common.actions.delete')}
                            variant="warning"
                            icon="delete"
                            onPress={() => {
                                handleDeleteLorebook(lorebook.id, lorebook.name)
                            }}
                        />
                        <ContextMenu.Button
                            label={t('common.actions.export')}
                            icon="export"
                            onPress={() => {
                                Lorebooks.exportToJSON(lorebook.id)
                            }}
                        />
                    </ContextMenu.Body>
                </ContextMenu>
            </ListCardSection>
        </ListCard>
    )
}

const LorebookEmpty = () => {
    const { t } = useTranslation()
    const { color, iconSize } = Theme.useTheme()
    return (
        <View
            style={{
                flex: 1,
                padding: 64,
                alignItems: 'center',
                rowGap: 12,
            }}>
            <AntDesign
                name="file-search"
                size={iconSize.empty}
                style={{ color: color.text._600 }}
            />
            <Text style={{ color: color.text._600 }}>{t('lorebook.empty')}</Text>
        </View>
    )
}

const LorebookManagerScreen = () => {
    const { data: lorebooks } = useLiveQueryAsync(Lorebooks.db.live.lorebookList(), {
        key: ['lorebook-list'],
        watch: [{ table: 'lorebooks' }],
    })
    const { hasOpenChat, activeIdSet } = useActiveLorebooks()
    const [selectedLorebook, setSelectedLorebook] = useState<{
        id: number
        name: string
    } | null>(null)
    const { t } = useTranslation()

    const sortedLorebooks = useMemo(() => {
        if (!hasOpenChat || activeIdSet.size === 0 || !lorebooks?.length) {
            return lorebooks
        }
        const active: LorebookType[] = []
        const inactive: LorebookType[] = []
        for (const item of lorebooks) {
            if (activeIdSet.has(String(item.id))) active.push(item)
            else inactive.push(item)
        }
        return [...active, ...inactive]
    }, [lorebooks, hasOpenChat, activeIdSet])

    return (
        <SafeAreaView style={{ paddingHorizontal: 12, rowGap: 8 }}>
            <HeaderTitle title={t('lorebook.title')} />
            <LorebookManagerHeaderButtons />
            <LorebookPreferenceEditor />

            <SectionTitle>{t('lorebook.title')}</SectionTitle>

            <FlatList
                style={{ marginTop: 8 }}
                data={sortedLorebooks}
                contentContainerStyle={{ rowGap: 12 }}
                keyExtractor={(item) => item.id.toString()}
                renderItem={({ item: lorebook }) => (
                    <LorebookListItem
                        lorebook={lorebook}
                        isActive={hasOpenChat && activeIdSet.has(String(lorebook.id))}
                        onPressUsage={(target) =>
                            setSelectedLorebook({ id: target.id, name: target.name })
                        }
                    />
                )}
                ListEmptyComponent={<LorebookEmpty />}
            />

            <LorebookCharactersModal
                visible={selectedLorebook !== null}
                lorebookId={selectedLorebook?.id}
                lorebookName={selectedLorebook?.name}
                onClose={() => setSelectedLorebook(null)}
            />
        </SafeAreaView>
    )
}

export default LorebookManagerScreen

const styles = StyleSheet.create({
    rowCard: {
        paddingHorizontal: 12,
        alignItems: 'center',
        columnGap: 12,
    },
    usageBadge: {
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderWidth: 1,
        flexShrink: 0,
    },
    badgePressed: {
        opacity: 0.72,
    },
    usageBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    namePressable: {
        flex: 1,
        minWidth: 0,
        paddingVertical: 12,
        justifyContent: 'center',
    },
    nameText: {
        flexShrink: 1,
    },
    trailingSection: {
        columnGap: 8,
        flexShrink: 0,
    },
    menuIcon: {
        paddingVertical: 12,
    },
})
