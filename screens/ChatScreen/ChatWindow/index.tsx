import { ImageBackground } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useRef, useState } from 'react'
import { FlatList, type FlatListProps, Image, StyleSheet, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import { useShallow } from 'zustand/react/shallow'

import Drawer from '@components/views/Drawer'
import { EdgeFadeFlatList } from '@components/views/EdgeFade'
import HeaderTitle from '@components/views/HeaderTitle'
import { AppSettings, AppSettingsDefault } from '@lib/constants/appSettings'
import { useDebounce } from '@lib/hooks/Debounce'
import { useLiveQuerySync } from '@lib/hooks/liveQuery'
import { useAppMode } from '@lib/state/AppMode'
import { useBackgroundStore } from '@lib/state/BackgroundImage'
import { Characters } from '@lib/state/characters'
import { Chats, ScrollData } from '@lib/state/chat'
import { withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { resolveChatBackground } from '@lib/utils/chatBackground'
import { AppDirectory } from '@lib/utils/File'

import { ChatActionAnchorProvider } from './ChatActionAnchor'
import ChatActionOverlay from './ChatActionOverlay'
import ChatFooter from './ChatFooter'
import ChatHeader from './ChatHeader'
import ChatItem from './ChatItem'
import ChatJumpButton from './ChatJumpButton'
import ChatModelName from './ChatModelName'

type ChatListItem = {
    index: number
    entryId: number
    isLastMessage: boolean
    isGreeting: boolean
    animateEntrance: boolean
}
const ChatCellRenderer: NonNullable<FlatListProps<ChatListItem>['CellRendererComponent']> = ({
    item,
    index: _cellIndex,
    ...rest
}) => (
    <ChatItem
        index={item.index}
        entryId={item.entryId}
        isLastMessage={item.isLastMessage}
        isGreeting={item.isGreeting}
        animateEntrance={item.animateEntrance}
        {...rest}
    />
)

type ChatWindowProps = {
    chatId: number
    scrollData?: ScrollData
}

const ChatWindow: React.FC<ChatWindowProps> = ({ chatId, scrollData }) => {
    const backgroundImage = Characters.useCharacterState((state) => state.card?.background_image)
    const characterImageId = Characters.useCharacterState((state) => state.card?.image_id)
    const { color } = Theme.useTheme()

    const { appMode } = useAppMode()
    const [saveScroll] = useMMKVBoolean(AppSettings.SaveScrollPosition)
    const [showModelname] = useMMKVBoolean(AppSettings.ShowModelInChat)
    const [showJump, setShowJump] = useState(false)
    const [autoScroll] = useMMKVBoolean(AppSettings.AutoScroll)
    const [useCharacterAvatar] = useMMKVBoolean(AppSettings.CharacterAvatarBackground)
    const [failedAvatarUri, setFailedAvatarUri] = useState<string | null>(null)
    const scrolledRequest = useRef<ScrollData | undefined>(undefined)

    const { data: entryIdList, updatedAt } = useLiveQuerySync(Chats.db.live.messageIds(chatId), {
        key: ['chat-entry-ids', chatId],
        watch: [{ table: 'chat_entries' }],
    })

    const [entranceState, setEntranceState] = useState<{
        chatId: number
        knownIds: Set<number>
        newIds: Set<number>
        initialized: boolean
    }>(() => ({
        chatId,
        knownIds: new Set(updatedAt ? entryIdList.map((item) => item.id) : []),
        newIds: new Set<number>(),
        initialized: !!updatedAt,
    }))

    let activeEntrance = entranceState
    if (entranceState.chatId !== chatId) {
        activeEntrance = {
            chatId,
            knownIds: new Set(updatedAt ? entryIdList.map((item) => item.id) : []),
            newIds: new Set<number>(),
            initialized: !!updatedAt,
        }
        setEntranceState(activeEntrance)
    } else if (!entranceState.initialized && updatedAt) {
        activeEntrance = {
            chatId,
            knownIds: new Set(entryIdList.map((item) => item.id)),
            newIds: new Set<number>(),
            initialized: true,
        }
        setEntranceState(activeEntrance)
    } else if (entranceState.initialized) {
        const addedIds = entryIdList
            .map((item) => item.id)
            .filter((id) => !entranceState.knownIds.has(id))
        if (addedIds.length > 0) {
            const nextKnown = new Set(entranceState.knownIds)
            for (const id of addedIds) nextKnown.add(id)
            activeEntrance = {
                chatId,
                knownIds: nextKnown,
                newIds: new Set(addedIds),
                initialized: true,
            }
            setEntranceState(activeEntrance)
        }
    }

    useEffect(() => {
        if (entranceState.newIds.size === 0) return
        const timer = setTimeout(() => {
            setEntranceState((current) =>
                current.newIds.size === 0 ? current : { ...current, newIds: new Set<number>() }
            )
        }, 600)
        return () => clearTimeout(timer)
    }, [entranceState.newIds])

    const { cause: scrollCause, index: scrollIndex } = scrollData ?? {}
    const flatlistRef = useRef<FlatList | null>(null)
    const { showSettings, showChat } = Drawer.useDrawerStore(
        useShallow((state) => ({
            showSettings: state.values?.[Drawer.ID.SETTINGS],
            showChat: state.values?.[Drawer.ID.CHATLIST],
        }))
    )

    const updateScrollPosition = useDebounce((position: number, chatId: number) => {
        if (chatId) {
            Chats.db.update.chat(chatId, { scroll_offset: position })
        }
    }, 200)

    const image = useBackgroundStore((state) => state.image)
    const avatarBlur = useBackgroundStore((state) => state.avatarBlur)
    const avatarDim = useBackgroundStore((state) => state.avatarDim)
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
        characterBackgroundImage: backgroundImage,
        characterBackgroundUri:
            typeof backgroundImage === 'number' && backgroundImage >= 0
                ? Characters.getCardImageUri(backgroundImage)
                : undefined,
        globalImage: image,
        globalImageUri: image ? AppDirectory.Assets + image : undefined,
        avatarBlur,
        avatarDim,
    })
    const ambientTop = withAlpha(color.primary._500, 0.14)
    const ambientMid = withAlpha(color.primary._500, 0.05)
    const ambientClear = withAlpha(color.primary._500, 0)

    useEffect(() => {
        if (
            !scrollData ||
            scrolledRequest.current === scrollData ||
            scrollIndex === undefined ||
            entryIdList.length === 0
        )
            return
        const isSave = scrollCause === 'saveScroll'
        scrolledRequest.current = scrollData
        if (isSave && !saveScroll) return
        const offset = Math.min(entryIdList.length - 1, Math.max(0, scrollIndex + (isSave ? 1 : 0)))
        if (scrollCause === 'search' || offset > 2)
            flatlistRef.current?.scrollToIndex({
                index: offset,
                animated: scrollCause === 'search',
                viewOffset: 32,
            })
    }, [scrollData, scrollCause, scrollIndex, saveScroll, entryIdList.length])

    return (
        <ChatActionAnchorProvider>
            <View style={{ flex: 1, backgroundColor: color.neutral._100 }}>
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
                            cachePolicy="none"
                            style={StyleSheet.absoluteFill}
                            source={{ uri: resolvedBackground.uri }}
                        />
                    </View>
                )}
                {resolvedBackground.kind === 'solid' && (
                    <LinearGradient
                        pointerEvents="none"
                        colors={[ambientTop, ambientMid, ambientClear]}
                        locations={[0, 0.5, 1]}
                        start={{ x: 0.5, y: 0 }}
                        end={{ x: 0.5, y: 1 }}
                        style={styles.ambientGlow}
                    />
                )}
                {showModelname && appMode === 'local' && (
                    <HeaderTitle
                        headerTitle={() => !showSettings && !showChat && <ChatModelName />}
                    />
                )}

                <EdgeFadeFlatList
                    containerStyle={{ flex: 1 }}
                    CellRendererComponent={ChatCellRenderer}
                    ref={flatlistRef}
                    maintainVisibleContentPosition={
                        autoScroll ? null : { minIndexForVisible: 0, autoscrollToTopThreshold: 50 }
                    }
                    keyboardShouldPersistTaps="handled"
                    removeClippedSubviews={false}
                    inverted
                    data={entryIdList.map((item, index) => ({
                        index: entryIdList.length - index - 1,
                        entryId: item.id,
                        isGreeting: index === entryIdList.length - 1,
                        isLastMessage: index === 0,
                        animateEntrance: activeEntrance.newIds.has(item.id),
                    }))}
                    keyExtractor={(item) => item.entryId.toString()}
                    renderItem={() => <></>}
                    scrollEventThrottle={16}
                    onViewableItemsChanged={(item) => {
                        const index = item.viewableItems?.at(0)?.index

                        if (index && chatId)
                            updateScrollPosition(
                                index - (item.viewableItems.length === 1 ? 1 : 0),
                                chatId
                            )
                        if (index) {
                            setShowJump(index > 15)
                        }
                    }}
                    onScrollToIndexFailed={(error) => {
                        flatlistRef.current?.scrollToOffset({
                            offset: error.averageItemLength * error.index,
                            animated: true,
                        })
                        setTimeout(() => {
                            if (entryIdList.length !== 0 && flatlistRef.current !== null) {
                                flatlistRef.current?.scrollToIndex({
                                    index: error.index,
                                    animated: true,
                                    viewOffset: 32,
                                })
                            }
                        }, 100)
                    }}
                    contentContainerStyle={{
                        paddingBottom: 32,
                        rowGap: 8,
                    }}
                    ListFooterComponent={
                        updatedAt && (() => <ChatFooter chatLength={entryIdList.length} />)
                    }
                    ListHeaderComponent={ChatHeader}
                />
                <ChatJumpButton
                    jump={() => {
                        setShowJump(false)
                        flatlistRef?.current?.scrollToIndex({
                            index: 0,
                            animated: false,
                            viewPosition: 1,
                        })
                    }}
                    visible={showJump}
                />

                <ChatActionOverlay chatId={chatId} />
            </View>
        </ChatActionAnchorProvider>
    )
}

export default ChatWindow

const styles = StyleSheet.create({
    ambientGlow: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 180,
        zIndex: 0,
    },
})
