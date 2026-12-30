import { usePathname, useRootNavigationState } from 'expo-router'
import { useMemo } from 'react'

import type { LorebookType } from '@db/schema'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Characters } from '@lib/state/characters'
import { Chats } from '@lib/state/chat'

import { type CharacterLorebookMap, useCharacterLorebooksStore } from './attachments'
import { db } from './db'
import { normalizeLorebookId, normalizeLorebookIds } from './ids'

const EMPTY_IDS: string[] = []
const EMPTY_LOREBOOKS: LorebookType[] = []
const EXPO_ROOT_SLOT_NAME = '__root'

type NavigationRouteLike = {
    name?: string
    state?: NavigationStateLike
}

export type NavigationStateLike = {
    index?: number
    routes?: readonly NavigationRouteLike[]
}

const normalizeRouteName = (name?: string): string => (name ? name.replace(/^\/+/, '') : '')

const isValidEntityId = (id: unknown): id is number =>
    typeof id === 'number' && Number.isInteger(id) && id >= 0

/**
 * Recursively checks whether `targetRouteName` exists in a React Navigation / Expo Router
 * navigation state tree. Handles Expo Router's outer `__root` wrapper slot by inspecting
 * the active outer route when `index` is present, while checking all entries in inner stacks
 * so routes beneath the top screen (e.g. `chat` under `lorebooks/index`) are detected.
 */
export const hasRouteInNavigationState = (
    state: NavigationStateLike | undefined,
    targetRouteName: string
): boolean => {
    const routes = state?.routes
    if (!routes || routes.length === 0) return false
    const normalizedTarget = normalizeRouteName(targetRouteName)
    if (!normalizedTarget) return false

    const hasRootSlot = routes.some((route) => route.name === EXPO_ROOT_SLOT_NAME)
    if (hasRootSlot && typeof state.index === 'number') {
        const activeRoute = routes[state.index]
        if (!activeRoute) return false
        if (normalizeRouteName(activeRoute.name) === normalizedTarget) return true
        return hasRouteInNavigationState(activeRoute.state, normalizedTarget)
    }

    return routes.some((route) => {
        if (normalizeRouteName(route.name) === normalizedTarget) return true
        return hasRouteInNavigationState(route.state, normalizedTarget)
    })
}

export type ActiveLorebookParams = {
    hasOpenChat: boolean
    chatId?: number
    characterId?: number
    attachments: CharacterLorebookMap
}

/**
 * Pure selector returning normalized lorebook IDs active in the currently open chat.
 * Returns an empty array whenever no chat route is open or chat/character IDs are missing.
 */
export const getActiveLorebookIds = ({
    hasOpenChat,
    chatId,
    characterId,
    attachments,
}: ActiveLorebookParams): string[] => {
    if (!hasOpenChat || !isValidEntityId(chatId) || !isValidEntityId(characterId)) {
        return EMPTY_IDS
    }
    const attached = attachments[String(characterId)]
    if (!attached || attached.length === 0) return EMPTY_IDS
    const normalized = normalizeLorebookIds(attached)
    return normalized.length > 0 ? normalized : EMPTY_IDS
}

const useOpenChatContext = () => {
    // useRootNavigationState() calls parent.getState() without subscribing; usePathname()
    // subscribes to routeInfo updates so consumers re-evaluate on push/pop transitions.
    usePathname()
    const rootNavigationState = useRootNavigationState()
    const chatId = Chats.useChatState((state) => state.id)
    const characterId = Characters.useCharacterState((state) => state.id)

    const hasChatRoute = hasRouteInNavigationState(rootNavigationState, 'chat')
    const hasOpenChat = hasChatRoute && isValidEntityId(chatId) && isValidEntityId(characterId)

    return { hasOpenChat, chatId, characterId }
}

/**
 * Returns true only when the `'chat'` route is present in the navigation stack
 * AND both active chat ID and character ID are valid numbers (guarding against stale state).
 */
export const useHasOpenChat = (): boolean => {
    return useOpenChatContext().hasOpenChat
}

/**
 * Shared reactive hook returning `{ hasOpenChat, activeIds, activeIdSet, activeLorebooks }`.
 * Explicitly returns empty arrays when no chat is open or nothing is attached so cached
 * query rows can never linger across navigation transitions.
 */
export const useActiveLorebooks = () => {
    const { hasOpenChat, chatId, characterId } = useOpenChatContext()
    const attachments = useCharacterLorebooksStore((state) => state.attachments)

    const activeIds = useMemo(
        () =>
            getActiveLorebookIds({
                hasOpenChat,
                chatId,
                characterId,
                attachments,
            }),
        [hasOpenChat, chatId, characterId, attachments]
    )

    const activeIdSet = useMemo(() => new Set(activeIds), [activeIds])
    const shouldQuery = hasOpenChat && activeIds.length > 0

    const { data: queriedLorebooks } = useLiveQueryAsync(db.live.lorebookList(), {
        key: ['active-lorebooks-list'],
        watch: [{ table: 'lorebooks' }],
        enabled: shouldQuery,
        keepPreviousData: false,
    })

    const activeLorebooks = useMemo(() => {
        if (!shouldQuery || !queriedLorebooks || queriedLorebooks.length === 0) {
            return EMPTY_LOREBOOKS
        }
        const byId = new Map<string, LorebookType>()
        for (const book of queriedLorebooks) {
            const normalizedId = normalizeLorebookId(book.id)
            if (normalizedId) byId.set(normalizedId, book)
        }
        return activeIds
            .map((id) => byId.get(id))
            .filter((book): book is LorebookType => book !== undefined)
    }, [shouldQuery, queriedLorebooks, activeIds])

    return {
        hasOpenChat,
        activeIds,
        activeIdSet,
        activeLorebooks,
    }
}
