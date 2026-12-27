import AntDesign from '@react-native-vector-icons/ant-design/static'
import { count, eq } from 'drizzle-orm'
import * as DocumentPicker from 'expo-document-picker'
import { ImageBackground } from 'expo-image'
import { Redirect, useNavigation, useRouter } from 'expo-router'
import { usePreventRemove } from 'expo-router/build/react-navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import Animated, { FadeIn } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useShallow } from 'zustand/react/shallow'

import IconButton from '@components/buttons/IconButton'
import ThemedButton from '@components/buttons/ThemedButton'
import ThemedIcon from '@components/icons/ThemedIcon'
import ListEditorSheet from '@components/input/ListEditorSheet'
import ThemedTextInput from '@components/input/ThemedTextInput'
import CharacterLorebookPickerModal from '@components/lorebooks/CharacterLorebookPickerModal'
import Alert from '@components/views/Alert'
import Avatar from '@components/views/Avatar'
import AvatarViewer from '@components/views/AvatarViewer'
import ContextMenu from '@components/views/ContextMenu'
import HeaderButton from '@components/views/HeaderButton'
import HeaderTitle from '@components/views/HeaderTitle'
import { db } from '@db/db'
import { characterTags, tags } from '@db/schema'
import { Tokenizer } from '@lib/engine/Tokenizer'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { CharacterCard, Characters } from '@lib/state/characters'
import { Chats } from '@lib/state/chat'
import { useAvatarViewerStore } from '@lib/state/components/AvatarViewer'
import { Logger } from '@lib/state/Logger'
import {
    Lorebooks,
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
import { triggerLightImpactHaptic, triggerSelectionHaptic } from '@lib/utils/haptics'

type CardTokenMetrics = {
    description: number
    firstMes: number
    personality: number
    scenario: number
    mesExample: number
    activeGreeting: number
    creatorNotes: number
    systemPrompt: number
    postHistory: number
    total: number
}

const EMPTY_TOKEN_METRICS: CardTokenMetrics = {
    description: 0,
    firstMes: 0,
    personality: 0,
    scenario: 0,
    mesExample: 0,
    activeGreeting: 0,
    creatorNotes: 0,
    systemPrompt: 0,
    postHistory: 0,
    total: 0,
}

const useCardTokenMetrics = (
    cardDraft: CharacterCard | undefined,
    alternateGreetingIndex: number
): CardTokenMetrics => {
    const getTokenCount = Tokenizer.useTokenizerState((state) => state.getTokenCount)
    const hasTokenizer = Tokenizer.useTokenizerState((state) => Boolean(state.model))
    const [metrics, setMetrics] = useState<CardTokenMetrics>(EMPTY_TOKEN_METRICS)
    const tokenCacheRef = useRef<Map<string, number>>(new Map())
    const runIdRef = useRef(0)

    const description = cardDraft?.description ?? ''
    const firstMes = cardDraft?.first_mes ?? ''
    const personality = cardDraft?.personality ?? ''
    const scenario = cardDraft?.scenario ?? ''
    const mesExample = cardDraft?.mes_example ?? ''
    const creatorNotes = cardDraft?.creator_notes ?? ''
    const systemPrompt = cardDraft?.system_prompt ?? ''
    const postHistory = cardDraft?.post_history_instructions ?? ''
    const activeGreeting = cardDraft?.alternate_greetings?.[alternateGreetingIndex]?.greeting ?? ''
    const greetingsKey = useMemo(
        () => (cardDraft?.alternate_greetings ?? []).map((item) => item.greeting).join('\u0000'),
        [cardDraft?.alternate_greetings]
    )

    const hasMetricsChanged = (prev: CardTokenMetrics, next: CardTokenMetrics): boolean =>
        prev.description !== next.description ||
        prev.firstMes !== next.firstMes ||
        prev.personality !== next.personality ||
        prev.scenario !== next.scenario ||
        prev.mesExample !== next.mesExample ||
        prev.activeGreeting !== next.activeGreeting ||
        prev.creatorNotes !== next.creatorNotes ||
        prev.systemPrompt !== next.systemPrompt ||
        prev.postHistory !== next.postHistory ||
        prev.total !== next.total

    useEffect(() => {
        let cancelled = false
        const runId = ++runIdRef.current
        const timer = setTimeout(() => {
            void (async () => {
                if (!hasTokenizer) {
                    tokenCacheRef.current.clear()
                }

                const countText = async (value: string): Promise<number> => {
                    if (!value) return 0
                    if (hasTokenizer && tokenCacheRef.current.has(value)) {
                        return tokenCacheRef.current.get(value) ?? 0
                    }
                    const measured = await getTokenCount(value)
                    if (hasTokenizer) {
                        if (tokenCacheRef.current.size > 128) {
                            tokenCacheRef.current.clear()
                        }
                        tokenCacheRef.current.set(value, measured)
                    }
                    return measured
                }

                const [
                    descriptionCount,
                    firstMesCount,
                    personalityCount,
                    scenarioCount,
                    mesExampleCount,
                    activeGreetingCount,
                    creatorNotesCount,
                    systemPromptCount,
                    postHistoryCount,
                ] = await Promise.all([
                    countText(description),
                    countText(firstMes),
                    countText(personality),
                    countText(scenario),
                    countText(mesExample),
                    countText(activeGreeting),
                    countText(creatorNotes),
                    countText(systemPrompt),
                    countText(postHistory),
                ])

                if (cancelled || runId !== runIdRef.current) return

                const total =
                    descriptionCount +
                    firstMesCount +
                    personalityCount +
                    scenarioCount +
                    mesExampleCount +
                    activeGreetingCount

                const nextMetrics: CardTokenMetrics = {
                    description: descriptionCount,
                    firstMes: firstMesCount,
                    personality: personalityCount,
                    scenario: scenarioCount,
                    mesExample: mesExampleCount,
                    activeGreeting: activeGreetingCount,
                    creatorNotes: creatorNotesCount,
                    systemPrompt: systemPromptCount,
                    postHistory: postHistoryCount,
                    total,
                }

                setMetrics((prev) => (hasMetricsChanged(prev, nextMetrics) ? nextMetrics : prev))
            })()
        }, 300)

        return () => {
            cancelled = true
            clearTimeout(timer)
        }
    }, [
        hasTokenizer,
        getTokenCount,
        description,
        firstMes,
        personality,
        scenario,
        mesExample,
        activeGreeting,
        creatorNotes,
        systemPrompt,
        postHistory,
        greetingsKey,
    ])

    return metrics
}

type BentoCollapsibleTextTileProps = {
    title: string
    value: string
    tokenBadge: string
    emptyPreview: string
    expanded: boolean
    onToggle: () => void
    onChangeText?: (text: string) => void
    numberOfLines?: number
    readOnly?: boolean
}

export const formatCollapsedPreview = (value: string): string =>
    value
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()

const BentoCollapsibleTextTile = ({
    title,
    value,
    tokenBadge,
    emptyPreview,
    expanded,
    onToggle,
    onChangeText,
    numberOfLines = 10,
    readOnly = false,
}: BentoCollapsibleTextTileProps) => {
    const styles = useStyles()
    const { color } = Theme.useTheme()
    const trimmedPreview = formatCollapsedPreview(value)

    return (
        <View style={styles.bentoTile}>
            <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => {
                    triggerSelectionHaptic()
                    onToggle()
                }}
                style={({ pressed }) => [styles.tileHeader, pressed && { opacity: 0.78 }]}>
                <Text style={styles.tileTitle}>{title}</Text>
                <View style={styles.tileHeaderRight}>
                    <View style={styles.tokenBadge}>
                        <Text style={styles.tokenBadgeText}>{tokenBadge}</Text>
                    </View>
                    <AntDesign name={expanded ? 'up' : 'down'} size={14} color={color.text._400} />
                </View>
            </Pressable>

            {!expanded ? (
                <Pressable
                    onPress={() => {
                        triggerSelectionHaptic()
                        onToggle()
                    }}>
                    <Text
                        numberOfLines={2}
                        style={trimmedPreview ? styles.previewText : styles.previewPlaceholder}>
                        {trimmedPreview || emptyPreview}
                    </Text>
                </Pressable>
            ) : (
                <Animated.View entering={FadeIn.duration(140)}>
                    {readOnly ? (
                        <View style={styles.readOnlyBody}>
                            <Text selectable style={styles.readOnlyText}>
                                {value}
                            </Text>
                        </View>
                    ) : (
                        <ThemedTextInput
                            scrollEnabled
                            multiline
                            numberOfLines={numberOfLines}
                            fieldStyle={styles.recessedInputField}
                            style={{ minHeight: Math.min(220, Math.max(96, numberOfLines * 18)) }}
                            onChangeText={onChangeText}
                            value={value}
                        />
                    )}
                </Animated.View>
            )}
        </View>
    )
}

const CharacterEditorScreen = () => {
    const { t } = useTranslation()
    const styles = useStyles()
    const { color, spacing } = Theme.useTheme()
    const lightTheme = isLightTheme(color)
    const navigation = useNavigation()
    const router = useRouter()
    const { data } = useLiveQueryAsync(
        db
            .select({
                tag: tags.tag,
                id: tags.id,
                tagCount: count(characterTags.tag_id),
            })
            .from(tags)
            .leftJoin(characterTags, eq(characterTags.tag_id, tags.id))
            .groupBy(tags.id),
        { key: ['tag-counts'], watch: [{ table: 'tags' }, { table: 'character_tags' }] }
    )
    const { selectedCard, characterId, characterName, clearCharacterSelection } =
        Characters.useCharacterState(
            useShallow((state) => ({
                characterId: state.id,
                selectedCard: state.card,
                characterName: state.card?.name,
                clearCharacterSelection: state.unloadCard,
            }))
        )

    const [cardDraft, setCardDraft] = useState<CharacterCard | undefined>(selectedCard)
    const { chatId, resetId } = Chats.useChat()
    const backgroundImage = selectedCard?.background_image
    const setShowViewer = useAvatarViewerStore((state) => state.setShow)
    const [isDirty, setIsDirty] = useState(false)
    const [alternateGreetingIndex, setAlternateGreetingIndex] = useState(0)
    const [expandedTiles, setExpandedTiles] = useState<Record<string, boolean>>({})
    const [showLorebookPicker, setShowLorebookPicker] = useState(false)
    const attachedLorebookIds = useAttachedLorebookIds(characterId)
    const { data: lorebookList } = useLiveQueryAsync(Lorebooks.db.live.lorebookList(), {
        key: ['editor-lorebook-list'],
        watch: [{ table: 'lorebooks' }],
    })
    const attachedLorebooks = useMemo(() => {
        const byId = new Map(lorebookList.map((book) => [String(book.id), book]))
        return attachedLorebookIds
            .map((id) => byId.get(id))
            .filter((book): book is NonNullable<typeof book> => book !== undefined)
    }, [attachedLorebookIds, lorebookList])

    const tokenMetrics = useCardTokenMetrics(cardDraft, alternateGreetingIndex)

    const toggleTile = (key: string) => {
        setExpandedTiles((current) => ({ ...current, [key]: !current[key] }))
    }

    const previousSavedCard = useRef(selectedCard)
    useEffect(() => {
        // A dirty-flag change alone must not reset the draft before DB notifications arrive.
        if (previousSavedCard.current === selectedCard) return
        previousSavedCard.current = selectedCard
        setCardDraft((current) =>
            isDirty && current?.id === selectedCard?.id ? current : selectedCard
        )
    }, [selectedCard, isDirty])

    const updateCardDraft = (card: CharacterCard) => {
        if (!isDirty) setIsDirty(true)
        setCardDraft(card)
    }

    const handleSaveCharacterCard = async () => {
        if (!cardDraft || !characterId) return
        triggerLightImpactHaptic()
        const saved = await Characters.db.update.card(characterId, cardDraft)
        if (!saved || Characters.useCharacterState.getState().id !== characterId) return
        setCardDraft(saved)
        setIsDirty(false)
        Logger.infoToast(t('character.editor.messages.saved'))
    }

    usePreventRemove(isDirty, ({ data }) => {
        if (!characterId) return
        Alert.alert({
            title: t('character.editor.dialogs.unsavedChanges.title'),
            description: t('character.editor.dialogs.unsavedChanges.description'),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('common.actions.save'),
                    onPress: async () => {
                        await handleSaveCharacterCard()
                        navigation.dispatch(data.action)
                    },
                },
                {
                    label: t('character.editor.dialogs.unsavedChanges.discard'),
                    onPress: () => {
                        navigation.dispatch(data.action)
                    },
                    type: 'warning',
                },
            ],
        })
    })

    const handleExportCard = () => {
        try {
            if (!characterId) return
            Characters.actions
                .exportCard(characterId)
                .catch((e) => {
                    Logger.errorToast(t('character.editor.errors.exportFailed'))
                    Logger.error(e)
                })
                .then(() => {
                    Logger.infoToast(t('character.editor.messages.exported'))
                })
        } catch (e) {
            Logger.errorToast(t('character.editor.errors.export'), e)
        }
    }

    const handleDeleteCard = () => {
        Alert.alert({
            title: t('character.editor.dialogs.deleteCharacter.title'),
            description: t('character.editor.dialogs.deleteCharacter.description', {
                name: characterName,
            }),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('character.editor.dialogs.deleteCharacter.confirm'),
                    onPress: async () => {
                        await Characters.actions.deleteCard(characterId ?? -1)
                        clearCharacterSelection()
                        resetId()
                        setIsDirty(false)
                        Logger.info(t('character.editor.messages.deleted', { name: characterName }))
                    },
                    type: 'warning',
                },
            ],
        })
    }

    useEffect(() => {
        return () => {
            if (!chatId) clearCharacterSelection()
        }
    }, [chatId, clearCharacterSelection])

    const handleDeleteImage = () => {
        Alert.alert({
            title: t('character.editor.dialogs.deleteImage.title'),
            description: t('character.editor.dialogs.deleteImage.description'),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('character.editor.dialogs.deleteImage.confirm'),
                    onPress: async () => {
                        if (selectedCard) {
                            try {
                                await Characters.actions.deleteCardImage(selectedCard.id)
                            } catch (error) {
                                Logger.errorToast(t('common.errors.couldNotGetData'), error)
                            }
                        }
                    },
                    type: 'warning',
                },
            ],
        })
    }

    const handleImportImage = () => {
        DocumentPicker.getDocumentAsync({
            copyToCacheDirectory: true,
            type: 'image/*',
        })
            .then(async (result: DocumentPicker.DocumentPickerResult) => {
                if (result.canceled || !characterId) return
                await Characters.actions.updateCardImage(characterId, result.assets[0].uri)
            })
            .catch((error) => Logger.errorToast(t('common.errors.couldNotGetData'), error))
    }

    const handleAddAlternateGreeting = async () => {
        if (!characterId || !cardDraft) return
        const greetingId = await Characters.db.create.alternateGreeting(characterId)

        // optimistically update editor state

        const greetings = [
            ...(cardDraft?.alternate_greetings ?? []),
            { id: greetingId, greeting: '', character_id: characterId },
        ]
        updateCardDraft({ ...cardDraft, alternate_greetings: greetings })
        if (cardDraft.alternate_greetings.length !== 0) {
            setAlternateGreetingIndex(alternateGreetingIndex + 1)
        }
    }

    const deleteAlternateGreeting = async () => {
        const greetingId = cardDraft?.alternate_greetings[alternateGreetingIndex].id
        if (!greetingId || !characterId) {
            return
        }
        await Characters.db.delete.alternateGreeting(greetingId)
        const greetings = [...(cardDraft?.alternate_greetings ?? [])].filter(
            (item) => item.id !== greetingId
        )
        setAlternateGreetingIndex(0)
        updateCardDraft({ ...cardDraft, alternate_greetings: greetings })
    }

    const handleConfirmDeleteAlternateGreeting = async () => {
        Alert.alert({
            title: t('character.editor.dialogs.deleteAlternateMessage.title'),
            description: t('character.editor.dialogs.deleteAlternateMessage.description'),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('character.editor.dialogs.deleteAlternateMessage.confirm'),
                    onPress: async () => {
                        await deleteAlternateGreeting()
                    },
                    type: 'warning',
                },
            ],
        })
    }

    const headerRight = () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', columnGap: 10 }}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.actions.save')}
                disabled={!isDirty}
                onPress={handleSaveCharacterCard}
                style={({ pressed }) => [
                    styles.headerSavePill,
                    {
                        backgroundColor: isDirty
                            ? color.primary._500
                            : withAlpha(color.neutral._300, lightTheme ? 0.8 : 0.7),
                        opacity: !isDirty ? 0.45 : pressed ? 0.75 : 1,
                    },
                ]}>
                <AntDesign
                    name="save"
                    size={15}
                    color={isDirty ? getContrastingColor(color.primary._500) : color.text._400}
                />
                <Text
                    style={[
                        styles.headerSaveText,
                        {
                            color: isDirty
                                ? getContrastingColor(color.primary._500)
                                : color.text._400,
                        },
                    ]}>
                    {t('common.actions.save')}
                </Text>
            </Pressable>
            <ContextMenu placement="bottom">
                <ContextMenu.Trigger icon="setting" />
                <ContextMenu.Body>
                    <ContextMenu.Button
                        label={t('common.actions.export')}
                        icon="upload"
                        onPress={() => {
                            handleExportCard()
                        }}
                    />
                    <ContextMenu.Button
                        label={t('character.editor.actions.manageLinks')}
                        icon="link"
                        onPress={() => {
                            router.push('/characterLinks')
                        }}
                    />
                    <ContextMenu.Button
                        label={t('common.actions.delete')}
                        icon="delete"
                        onPress={() => {
                            handleDeleteCard()
                        }}
                        variant="warning"
                    />
                </ContextMenu.Body>
            </ContextMenu>
        </View>
    )

    if (!characterId) return <Redirect href=".." />
    const emptyPreviewLabel = t('character.editor.emptyStates.tapToEdit')

    return (
        <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
            <HeaderButton headerRight={headerRight} />
            <ImageBackground
                cachePolicy="none"
                style={styles.mainContainer}
                source={{
                    uri: backgroundImage ? Characters.getCardImageUri(backgroundImage) : '',
                }}>
                <HeaderTitle title={t('character.editor.title')} />
                <AvatarViewer editorButton={false} />

                {cardDraft && (
                    <KeyboardAwareScrollView
                        bottomOffset={16}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="always"
                        contentContainerStyle={styles.bentoGrid}>
                        <View style={styles.bentoHeaderRow}>
                            <View style={styles.portraitTile}>
                                <ContextMenu placement="right">
                                    <ContextMenu.Trigger>
                                        <Avatar
                                            targetImage={Characters.getCardImageUri(
                                                selectedCard?.image_id ?? -1
                                            )}
                                            style={styles.avatar}
                                        />
                                        <View style={styles.editBadge}>
                                            <AntDesign
                                                name="edit"
                                                size={12}
                                                color={getContrastingColor(color.primary._500)}
                                            />
                                        </View>
                                    </ContextMenu.Trigger>
                                    <ContextMenu.Body>
                                        <ContextMenu.Button
                                            label={t('character.editor.actions.changeImage')}
                                            icon="picture"
                                            closeOnPress={false}
                                            onPress={(close) => {
                                                close()
                                                handleImportImage()
                                            }}
                                        />
                                        <ContextMenu.Button
                                            label={t('character.editor.actions.changeBackground')}
                                            icon="picture"
                                            closeOnPress={false}
                                            onPress={async (close) => {
                                                close()
                                                await Characters.actions.importCardBackground(
                                                    characterId
                                                )
                                            }}
                                        />
                                        <ContextMenu.Button
                                            label={t('character.editor.actions.viewImage')}
                                            icon="search"
                                            closeOnPress={false}
                                            onPress={(close) => {
                                                close()
                                                setShowViewer(true)
                                            }}
                                        />
                                        <ContextMenu.Button
                                            label={t('character.editor.dialogs.deleteImage.confirm')}
                                            icon="delete"
                                            closeOnPress={false}
                                            onPress={(close) => {
                                                close()
                                                handleDeleteImage()
                                            }}
                                            variant="warning"
                                        />
                                        <ContextMenu.Button
                                            hidden={!backgroundImage}
                                            label={t('character.editor.actions.removeBackground')}
                                            icon="delete"
                                            closeOnPress={false}
                                            onPress={(close) => {
                                                close()
                                                if (backgroundImage)
                                                    Characters.actions.deleteCardBackground(
                                                        characterId
                                                    )
                                            }}
                                            variant="warning"
                                        />
                                    </ContextMenu.Body>
                                </ContextMenu>
                            </View>

                            <View style={styles.headerInfoTile}>
                                <ThemedTextInput
                                    placeholder={t('character.list.columns.name')}
                                    fieldStyle={styles.recessedInputField}
                                    onChangeText={(mes) => {
                                        updateCardDraft({
                                            ...cardDraft,
                                            name: mes,
                                        })
                                    }}
                                    value={cardDraft?.name}
                                />
                                <View style={styles.headerActionRow}>
                                    <View style={styles.summaryPill}>
                                        <Text numberOfLines={1} style={styles.summaryPillText}>
                                            {t('character.editor.metrics.tokenSummary', {
                                                description: tokenMetrics.description,
                                                total: tokenMetrics.total,
                                            })}
                                        </Text>
                                    </View>
                                    <ThemedButton
                                        disabled={!isDirty}
                                        iconName="save"
                                        iconSize={15}
                                        label={t('common.actions.save')}
                                        onPress={handleSaveCharacterCard}
                                        variant="primary"
                                        level="primary"
                                        viewStyle={styles.compactSaveButton}
                                        labelStyle={styles.compactSaveLabel}
                                    />
                                </View>
                            </View>
                        </View>

                        <BentoCollapsibleTextTile
                            title={t('character.editor.fields.description')}
                            value={cardDraft?.description ?? ''}
                            tokenBadge={t('character.editor.metrics.tokenBadge', {
                                count: tokenMetrics.description,
                            })}
                            emptyPreview={emptyPreviewLabel}
                            expanded={!!expandedTiles.description}
                            onToggle={() => toggleTile('description')}
                            numberOfLines={12}
                            onChangeText={(mes) => {
                                updateCardDraft({
                                    ...cardDraft,
                                    description: mes,
                                })
                            }}
                        />

                        <BentoCollapsibleTextTile
                            title={t('character.editor.fields.firstMessage')}
                            value={cardDraft?.first_mes ?? ''}
                            tokenBadge={t('character.editor.metrics.tokenBadge', {
                                count: tokenMetrics.firstMes,
                            })}
                            emptyPreview={emptyPreviewLabel}
                            expanded={!!expandedTiles.firstMes}
                            onToggle={() => toggleTile('firstMes')}
                            numberOfLines={12}
                            onChangeText={(mes) => {
                                updateCardDraft({
                                    ...cardDraft,
                                    first_mes: mes,
                                })
                            }}
                        />

                        <View style={styles.bentoTile}>
                            <View style={styles.tileHeader}>
                                <View style={styles.altGreetingTitleRow}>
                                    <Text style={styles.tileTitle}>
                                        {t('character.editor.fields.alternateGreeting')}
                                    </Text>
                                    {cardDraft.alternate_greetings.length !== 0 && (
                                        <View style={styles.tokenBadge}>
                                            <Text style={styles.tokenBadgeText}>
                                                {alternateGreetingIndex + 1} /{' '}
                                                {cardDraft.alternate_greetings.length}
                                            </Text>
                                        </View>
                                    )}
                                    {cardDraft.alternate_greetings.length !== 0 && (
                                        <View style={styles.tokenBadge}>
                                            <Text style={styles.tokenBadgeText}>
                                                {t('character.editor.metrics.tokenBadge', {
                                                    count: tokenMetrics.activeGreeting,
                                                })}
                                            </Text>
                                        </View>
                                    )}
                                </View>

                                <View style={styles.altGreetingActions}>
                                    {cardDraft.alternate_greetings.length > 0 && (
                                        <IconButton
                                            iconName="delete"
                                            iconSize={18}
                                            level="error"
                                            onPress={handleConfirmDeleteAlternateGreeting}
                                        />
                                    )}
                                    {cardDraft.alternate_greetings.length > 0 && (
                                        <IconButton
                                            onPress={() =>
                                                setAlternateGreetingIndex(
                                                    Math.max(alternateGreetingIndex - 1, 0)
                                                )
                                            }
                                            iconName="left"
                                            iconSize={18}
                                            disabled={alternateGreetingIndex === 0}
                                        />
                                    )}
                                    {alternateGreetingIndex ===
                                        cardDraft.alternate_greetings.length - 1 ||
                                    cardDraft.alternate_greetings.length === 0 ? (
                                        <IconButton
                                            onPress={handleAddAlternateGreeting}
                                            iconName="plus"
                                            iconSize={18}
                                        />
                                    ) : (
                                        <IconButton
                                            onPress={() =>
                                                setAlternateGreetingIndex(
                                                    Math.min(
                                                        alternateGreetingIndex + 1,
                                                        cardDraft.alternate_greetings.length - 1
                                                    )
                                                )
                                            }
                                            iconName="right"
                                            iconSize={18}
                                        />
                                    )}
                                </View>
                            </View>

                            {cardDraft.alternate_greetings.length !== 0 ? (
                                <ThemedTextInput
                                    multiline
                                    numberOfLines={8}
                                    fieldStyle={styles.recessedInputField}
                                    style={{ minHeight: 112 }}
                                    onChangeText={(mes) => {
                                        const greetings = [...cardDraft.alternate_greetings]
                                        greetings[alternateGreetingIndex].greeting = mes
                                        updateCardDraft({
                                            ...cardDraft,
                                            alternate_greetings: greetings,
                                        })
                                    }}
                                    value={
                                        cardDraft?.alternate_greetings?.[alternateGreetingIndex]
                                            .greeting ?? ''
                                    }
                                />
                            ) : (
                                <Text
                                    style={[
                                        styles.previewPlaceholder,
                                        {
                                            borderColor: getSurfaceHairlineColor(color),
                                            borderWidth: 1,
                                            borderRadius: 10,
                                            padding: spacing.m,
                                        },
                                    ]}>
                                    {t('character.editor.emptyStates.noAlternateGreetings')}
                                </Text>
                            )}
                        </View>

                        <BentoCollapsibleTextTile
                            title={t('character.editor.fields.personality')}
                            value={cardDraft?.personality ?? ''}
                            tokenBadge={t('character.editor.metrics.tokenBadge', {
                                count: tokenMetrics.personality,
                            })}
                            emptyPreview={emptyPreviewLabel}
                            expanded={!!expandedTiles.personality}
                            onToggle={() => toggleTile('personality')}
                            numberOfLines={6}
                            onChangeText={(mes) => {
                                updateCardDraft({
                                    ...cardDraft,
                                    personality: mes,
                                })
                            }}
                        />

                        <BentoCollapsibleTextTile
                            title={t('character.editor.fields.scenario')}
                            value={cardDraft?.scenario ?? ''}
                            tokenBadge={t('character.editor.metrics.tokenBadge', {
                                count: tokenMetrics.scenario,
                            })}
                            emptyPreview={emptyPreviewLabel}
                            expanded={!!expandedTiles.scenario}
                            onToggle={() => toggleTile('scenario')}
                            numberOfLines={6}
                            onChangeText={(mes) => {
                                updateCardDraft({
                                    ...cardDraft,
                                    scenario: mes,
                                })
                            }}
                        />

                        <BentoCollapsibleTextTile
                            title={t('character.editor.fields.exampleMessages')}
                            value={cardDraft?.mes_example ?? ''}
                            tokenBadge={t('character.editor.metrics.tokenBadge', {
                                count: tokenMetrics.mesExample,
                            })}
                            emptyPreview={emptyPreviewLabel}
                            expanded={!!expandedTiles.mesExample}
                            onToggle={() => toggleTile('mesExample')}
                            numberOfLines={12}
                            onChangeText={(mes) => {
                                updateCardDraft({
                                    ...cardDraft,
                                    mes_example: mes,
                                })
                            }}
                        />

                        <View style={styles.bentoTile}>
                            <View style={styles.tileHeader}>
                                <Text style={styles.tileTitle}>
                                    {t('character.editor.fields.tags')}
                                </Text>
                                <View style={styles.tokenBadge}>
                                    <Text style={styles.tokenBadgeText}>
                                        {cardDraft?.tags?.length ?? 0}
                                    </Text>
                                </View>
                            </View>
                            <ListEditorSheet
                                showLabel={false}
                                title={t('character.editor.fields.tags')}
                                placeholder={t('character.editor.fields.tagsPlaceholder')}
                                commitMode="confirm"
                                keyExtractor={(tag) => tag}
                                labelExtractor={(tag) => tag}
                                createItem={(text) => {
                                    const tag = text.trim()
                                    if (!tag) throw new Error(t('listEditor.emptyValueError'))
                                    return tag
                                }}
                                suggestions={data.map((item) => item.tag)}
                                value={cardDraft?.tags.map((item) => item.tag.tag) ?? []}
                                onChangeValue={(value) => {
                                    const newTags = value
                                        .filter((v) => !cardDraft.tags.some((a) => a.tag.tag === v))
                                        .map((a) => {
                                            const existing = data.filter(
                                                (item) => item.tag === a
                                            )?.[0]
                                            if (existing) {
                                                return { tag_id: existing.id, tag: existing }
                                            }
                                            return { tag_id: -1, tag: { tag: a, id: -1 } }
                                        })
                                    updateCardDraft({
                                        ...cardDraft,
                                        tags: [
                                            ...cardDraft.tags.filter((v) =>
                                                value.some((a) => a === v.tag.tag)
                                            ),
                                            ...newTags,
                                        ],
                                    })
                                }}
                            />
                        </View>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('character.editor.lorebooks.title')}
                            onPress={() => {
                                triggerSelectionHaptic()
                                setShowLorebookPicker(true)
                            }}
                            style={({ pressed }) => [styles.bentoTile, pressed && { opacity: 0.78 }]}>
                            <View style={styles.tileHeader}>
                                <View style={styles.linksTitleCluster}>
                                    <ThemedIcon
                                        iconName="book"
                                        size={16}
                                        color={color.primary._500}
                                    />
                                    <Text style={styles.tileTitle}>
                                        {t('character.editor.lorebooks.title')}
                                    </Text>
                                </View>
                                <View style={styles.tileHeaderRight}>
                                    <View style={styles.tokenBadge}>
                                        <Text style={styles.tokenBadgeText}>
                                            {t('character.editor.lorebooks.attachedCount', {
                                                count: attachedLorebookIds.length,
                                            })}
                                        </Text>
                                    </View>
                                    <AntDesign name="right" size={14} color={color.text._400} />
                                </View>
                            </View>
                            {attachedLorebooks.length > 0 ? (
                                <View style={styles.lorebookChipRow}>
                                    {attachedLorebooks.map((book) => (
                                        <View key={book.id} style={styles.lorebookChip}>
                                            <Text numberOfLines={1} style={styles.lorebookChipText}>
                                                {book.name}
                                            </Text>
                                            <Pressable
                                                accessibilityRole="button"
                                                accessibilityLabel={t(
                                                    'character.editor.lorebooks.removeAria',
                                                    { name: book.name }
                                                )}
                                                hitSlop={6}
                                                onPress={(event) => {
                                                    event.stopPropagation?.()
                                                    triggerSelectionHaptic()
                                                    useCharacterLorebooksStore
                                                        .getState()
                                                        .detach(characterId, book.id)
                                                }}
                                                style={styles.lorebookChipRemove}>
                                                <ThemedIcon
                                                    iconName="close"
                                                    size={11}
                                                    color={color.text._300}
                                                />
                                            </Pressable>
                                        </View>
                                    ))}
                                </View>
                            ) : (
                                <Text style={styles.previewPlaceholder}>
                                    {t('character.editor.lorebooks.empty')}
                                </Text>
                            )}
                        </Pressable>

                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('character.editor.actions.manageLinks')}
                            onPress={() => {
                                triggerSelectionHaptic()
                                router.push('/characterLinks')
                            }}
                            style={({ pressed }) => [styles.bentoTile, pressed && { opacity: 0.78 }]}>
                            <View style={styles.tileHeader}>
                                <View style={styles.linksTitleCluster}>
                                    <AntDesign name="link" size={16} color={color.primary._500} />
                                    <Text style={styles.tileTitle}>
                                        {t('character.editor.actions.manageLinks')}
                                    </Text>
                                </View>
                                <View style={styles.tileHeaderRight}>
                                    <View style={styles.tokenBadge}>
                                        <Text style={styles.tokenBadgeText}>
                                            {t('character.editor.links.linkedCount', {
                                                count: cardDraft.links?.length ?? 0,
                                            })}
                                        </Text>
                                    </View>
                                    <AntDesign name="right" size={14} color={color.text._400} />
                                </View>
                            </View>
                            <Text numberOfLines={2} style={styles.previewText}>
                                {t('character.editor.links.description')}
                            </Text>
                        </Pressable>

                        {!!cardDraft.creator_notes.trim() && (
                            <BentoCollapsibleTextTile
                                readOnly
                                title={t('character.editor.fields.creatorNotes')}
                                value={cardDraft.creator_notes}
                                tokenBadge={t('character.editor.metrics.tokenBadge', {
                                    count: tokenMetrics.creatorNotes,
                                })}
                                emptyPreview={emptyPreviewLabel}
                                expanded={!!expandedTiles.creatorNotes}
                                onToggle={() => toggleTile('creatorNotes')}
                            />
                        )}

                        {!!cardDraft.system_prompt.trim() && (
                            <BentoCollapsibleTextTile
                                readOnly
                                title={t('character.editor.fields.systemPrompt')}
                                value={cardDraft.system_prompt}
                                tokenBadge={t('character.editor.metrics.tokenBadge', {
                                    count: tokenMetrics.systemPrompt,
                                })}
                                emptyPreview={emptyPreviewLabel}
                                expanded={!!expandedTiles.systemPrompt}
                                onToggle={() => toggleTile('systemPrompt')}
                            />
                        )}

                        {!!cardDraft.post_history_instructions.trim() && (
                            <BentoCollapsibleTextTile
                                readOnly
                                title={t('character.editor.fields.postHistory')}
                                value={cardDraft.post_history_instructions}
                                tokenBadge={t('character.editor.metrics.tokenBadge', {
                                    count: tokenMetrics.postHistory,
                                })}
                                emptyPreview={emptyPreviewLabel}
                                expanded={!!expandedTiles.postHistory}
                                onToggle={() => toggleTile('postHistory')}
                            />
                        )}
                    </KeyboardAwareScrollView>
                )}
            </ImageBackground>
            <CharacterLorebookPickerModal
                visible={showLorebookPicker}
                characterId={characterId}
                characterName={cardDraft?.name || characterName}
                onClose={() => setShowLorebookPicker(false)}
            />
        </SafeAreaView>
    )
}

const useStyles = () => {
    const { color, fontSize, spacing } = Theme.useTheme()
    const light = isLightTheme(color)
    const catchlight = getCardCatchlightStyle(color)
    const hairline = getSurfaceHairlineColor(color)
    const tileBg = color.neutral._200 ?? color.neutral._100

    return StyleSheet.create({
        mainContainer: {
            flex: 1,
            paddingHorizontal: spacing.l,
            paddingTop: spacing.m,
        },

        bentoGrid: {
            rowGap: spacing.m,
            paddingBottom: spacing.xl3,
        },

        bentoHeaderRow: {
            flexDirection: 'row',
            alignItems: 'stretch',
            columnGap: spacing.m,
        },

        portraitTile: {
            width: 100,
            borderRadius: 20,
            backgroundColor: tileBg,
            alignItems: 'center',
            justifyContent: 'center',
            padding: spacing.sm,
            ...catchlight,
        },

        avatar: {
            width: 84,
            height: 84,
            borderRadius: 18,
            borderColor: withAlpha(color.primary._500, 0.65),
            borderWidth: 1.5,
        },

        editBadge: {
            position: 'absolute',
            right: 2,
            bottom: 2,
            width: 24,
            height: 24,
            borderRadius: 8,
            backgroundColor: color.primary._500,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: tileBg,
        },

        headerInfoTile: {
            flex: 1,
            minWidth: 0,
            borderRadius: 18,
            backgroundColor: tileBg,
            padding: spacing.l,
            justifyContent: 'space-between',
            rowGap: spacing.m,
            ...catchlight,
        },

        headerActionRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: spacing.m,
        },

        summaryPill: {
            flex: 1,
            minWidth: 0,
            borderRadius: 999,
            paddingHorizontal: spacing.m,
            paddingVertical: 6,
            backgroundColor: withAlpha(color.neutral._300, light ? 0.72 : 0.7),
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairline,
        },

        summaryPillText: {
            color: color.text._200,
            fontSize: fontSize.s,
            fontWeight: '500',
            fontVariant: ['tabular-nums'],
        },

        compactSaveButton: {
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderRadius: 10,
            columnGap: 5,
        },

        compactSaveLabel: {
            fontSize: fontSize.s,
            fontWeight: '600',
        },

        headerSavePill: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 5,
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 6,
        },

        headerSaveText: {
            fontSize: fontSize.s,
            fontWeight: '600',
        },

        bentoTile: {
            borderRadius: 16,
            backgroundColor: tileBg,
            padding: spacing.l,
            rowGap: spacing.m,
            ...catchlight,
        },

        tileHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: spacing.m,
        },

        tileHeaderRight: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.m,
        },

        tileTitle: {
            color: color.text._100,
            fontSize: fontSize.m,
            fontWeight: '600',
            flexShrink: 1,
        },

        tokenBadge: {
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 3,
            backgroundColor: withAlpha(color.neutral._300, light ? 0.75 : 0.72),
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairline,
        },

        tokenBadgeText: {
            color: color.text._300,
            fontSize: 11,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
        },

        previewText: {
            color: color.text._400,
            fontSize: fontSize.s,
            lineHeight: 19,
        },

        previewPlaceholder: {
            color: color.text._500,
            fontSize: fontSize.s,
            fontStyle: 'italic',
            lineHeight: 19,
        },

        recessedInputField: {
            backgroundColor: withAlpha(color.neutral._100, light ? 0.85 : 0.65),
            borderColor: hairline,
            borderRadius: 10,
        },

        readOnlyBody: {
            backgroundColor: withAlpha(color.neutral._100, light ? 0.85 : 0.65),
            borderColor: hairline,
            borderWidth: 1,
            borderRadius: 10,
            padding: spacing.l,
        },

        readOnlyText: {
            color: color.text._200,
            fontSize: fontSize.m,
            lineHeight: 20,
        },

        altGreetingTitleRow: {
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: spacing.s,
        },

        altGreetingActions: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.l,
        },

        linksTitleCluster: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.m,
            flex: 1,
            minWidth: 0,
        },

        lorebookChipRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: spacing.s,
        },

        lorebookChip: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 6,
            maxWidth: '100%',
            borderRadius: 999,
            paddingLeft: 10,
            paddingRight: 6,
            paddingVertical: 5,
            backgroundColor: withAlpha(color.primary._500, light ? 0.12 : 0.18),
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: withAlpha(color.primary._500, 0.35),
        },

        lorebookChipText: {
            color: color.text._100,
            fontSize: fontSize.s,
            fontWeight: '500',
            flexShrink: 1,
        },

        lorebookChipRemove: {
            width: 18,
            height: 18,
            borderRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: withAlpha(color.neutral._300, light ? 0.72 : 0.6),
        },
    })
}

export default CharacterEditorScreen
