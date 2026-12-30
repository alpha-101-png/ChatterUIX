import { useRootNavigationState } from 'expo-router'
import { useMemo } from 'react'

import type { LorebookType } from '@db/schema'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Characters } from '@lib/state/characters'
import { Chats } from '@lib/state/chat'

import { type CharacterLorebookMap, useCharacterLorebooksStore } from './attachments'
import { db } from './db'
import { normalizeLorebookIds } from './ids'

const EMPTY_IDS: string[] = []
const EMPTY_LOREBOOKS: LorebookType[] = []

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
    if (!hasOpenChat || typeof chatId !== 'number' || typeof characterId !== 'number') {
        return EMPTY_IDS
    }
    const attached = attachments[String(characterId)]
    if (!attached || attached.length === 0) return EMPTY_IDS
    const normalized = normalizeLorebookIds(attached)
    return normalized.length > 0 ? normalized : EMPTY_IDS
}

/**
 * Returns true only when the `'chat'` route is present in the root navigation stack
 * AND both active chat ID and character ID are set (guarding against stale global state).
 */
export const useHasOpenChat = (): boolean => {
    const rootNavigationState = useRootNavigationState()
    const chatId = Chats.useChatState((state) => state.id)
    const characterId = Characters.useCharacterState((state) => state.id)
    const hasChatRoute = Boolean(
        rootNavigationState?.routes?.some((route) => route.name === 'chat')
    )
    return hasChatRoute && typeof chatId === 'number' && typeof characterId === 'number'
}

/**
 * Shared reactive hook returning `{ hasOpenChat, activeIds, activeIdSet, activeLorebooks }`.
 * Explicitly returns empty arrays when no chat is open or nothing is attached so cached
 * query rows can never linger across navigation transitions.
 */
export const useActiveLorebooks = () => {
    const rootNavigationState = useRootNavigationState()
    const chatId = Chats.useChatState((state) => state.id)
    const characterId = Characters.useCharacterState((state) => state.id)
    const attachments = useCharacterLorebooksStore((state) => state.attachments)

    const hasChatRoute = Boolean(
        rootNavigationState?.routes?.some((route) => route.name === 'chat')
    )
    const hasOpenChat =
        hasChatRoute && typeof chatId === 'number' && typeof characterId === 'number'

    const activeIds = useMemo(
        () =>
            getActiveLorebookIds({
                hasOpenChat: hasChatRoute,
                chatId,
                characterId,
                attachments,
            }),
        [hasChatRoute, chatId, characterId, attachments]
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
        const byId = new Map(queriedLorebooks.map((book) => [String(book.id), book]))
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
