import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { Storage } from '@lib/constants/storageKeys'
import { createMMKVStorage } from '@lib/storage/MMKV'

import { normalizeLorebookId, normalizeLorebookIds, parseNumericLorebookIds } from './ids'

export { normalizeLorebookIds, parseNumericLorebookIds }

export type CharacterLorebookMap = Record<string, string[]>

const EMPTY_IDS: string[] = []

const toKey = (id: number | string): string => String(id)

const sanitizeAttachmentMap = (raw: unknown): CharacterLorebookMap => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const sanitized: CharacterLorebookMap = {}
    for (const [charKey, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!Array.isArray(value)) continue
        const normalized = normalizeLorebookIds(value as (number | string)[])
        if (normalized.length > 0) {
            sanitized[charKey] = normalized
        }
    }
    return sanitized
}

export type CharacterLorebooksStore = {
    attachments: CharacterLorebookMap
    getAttachedIds: (characterId?: number | string) => string[]
    getAttachedNumericIds: (characterId?: number | string) => number[]
    isAttached: (characterId: number | string, lorebookId: number | string) => boolean
    attach: (characterId: number | string, lorebookId: number | string) => void
    detach: (characterId: number | string, lorebookId: number | string) => void
    toggle: (characterId: number | string, lorebookId: number | string) => boolean
    setAttached: (characterId: number | string, lorebookIds: readonly (number | string)[]) => void
    pruneLorebook: (lorebookId: number | string) => void
    removeCharacter: (characterId: number | string) => void
}

export const useCharacterLorebooksStore = create<CharacterLorebooksStore>()(
    persist(
        (set, get) => ({
            attachments: {},
            getAttachedIds: (characterId) => {
                if (characterId === undefined || characterId === null) return EMPTY_IDS
                const stored = get().attachments[toKey(characterId)]
                return stored ? normalizeLorebookIds(stored) : EMPTY_IDS
            },
            getAttachedNumericIds: (characterId) => {
                return parseNumericLorebookIds(get().getAttachedIds(characterId))
            },
            isAttached: (characterId, lorebookId) => {
                const normalized = normalizeLorebookId(lorebookId)
                if (!normalized) return false
                const list = get().attachments[toKey(characterId)]
                return list ? list.includes(normalized) : false
            },
            attach: (characterId, lorebookId) => {
                const normalized = normalizeLorebookId(lorebookId)
                if (!normalized) return
                const charKey = toKey(characterId)
                set((state) => {
                    const current = state.attachments[charKey] ?? EMPTY_IDS
                    if (current.includes(normalized)) return state
                    return {
                        attachments: {
                            ...state.attachments,
                            [charKey]: [...current, normalized],
                        },
                    }
                })
            },
            detach: (characterId, lorebookId) => {
                const normalized = normalizeLorebookId(lorebookId)
                if (!normalized) return
                const charKey = toKey(characterId)
                set((state) => {
                    const current = state.attachments[charKey]
                    if (!current || !current.includes(normalized)) return state
                    const nextList = current.filter((id) => id !== normalized)
                    const nextAttachments = { ...state.attachments }
                    if (nextList.length > 0) {
                        nextAttachments[charKey] = nextList
                    } else {
                        delete nextAttachments[charKey]
                    }
                    return { attachments: nextAttachments }
                })
            },
            toggle: (characterId, lorebookId) => {
                const normalized = normalizeLorebookId(lorebookId)
                if (!normalized) return false
                const charKey = toKey(characterId)
                let attached = false
                set((state) => {
                    const current = state.attachments[charKey] ?? EMPTY_IDS
                    if (current.includes(normalized)) {
                        attached = false
                        const nextList = current.filter((id) => id !== normalized)
                        const nextAttachments = { ...state.attachments }
                        if (nextList.length > 0) {
                            nextAttachments[charKey] = nextList
                        } else {
                            delete nextAttachments[charKey]
                        }
                        return { attachments: nextAttachments }
                    }
                    attached = true
                    return {
                        attachments: {
                            ...state.attachments,
                            [charKey]: [...current, normalized],
                        },
                    }
                })
                return attached
            },
            setAttached: (characterId, lorebookIds) => {
                const charKey = toKey(characterId)
                const normalized = normalizeLorebookIds(lorebookIds)
                set((state) => {
                    const current = state.attachments[charKey] ?? EMPTY_IDS
                    if (
                        current.length === normalized.length &&
                        current.every((id, idx) => id === normalized[idx])
                    ) {
                        return state
                    }
                    const nextAttachments = { ...state.attachments }
                    if (normalized.length > 0) {
                        nextAttachments[charKey] = normalized
                    } else {
                        delete nextAttachments[charKey]
                    }
                    return { attachments: nextAttachments }
                })
            },
            pruneLorebook: (lorebookId) => {
                const normalized = normalizeLorebookId(lorebookId)
                if (!normalized) return
                set((state) => {
                    let changed = false
                    const nextAttachments: CharacterLorebookMap = {}
                    for (const [charKey, ids] of Object.entries(state.attachments)) {
                        if (!ids.includes(normalized)) {
                            nextAttachments[charKey] = ids
                            continue
                        }
                        changed = true
                        const filtered = ids.filter((id) => id !== normalized)
                        if (filtered.length > 0) {
                            nextAttachments[charKey] = filtered
                        }
                    }
                    return changed ? { attachments: nextAttachments } : state
                })
            },
            removeCharacter: (characterId) => {
                const charKey = toKey(characterId)
                set((state) => {
                    if (!(charKey in state.attachments)) return state
                    const nextAttachments = { ...state.attachments }
                    delete nextAttachments[charKey]
                    return { attachments: nextAttachments }
                })
            },
        }),
        {
            version: 1,
            name: Storage.CharacterLorebooks,
            storage: createMMKVStorage(),
            partialize: (state) => ({
                attachments: state.attachments,
            }),
            merge: (persistedState, currentState) => {
                const persisted =
                    persistedState && typeof persistedState === 'object'
                        ? (persistedState as { attachments?: unknown })
                        : {}
                return {
                    ...currentState,
                    attachments: sanitizeAttachmentMap(persisted.attachments),
                }
            },
        }
    )
)

/** Returns the referentially stable array of attached lorebook ID strings for a character. */
export const useAttachedLorebookIds = (characterId?: number | string): string[] =>
    useCharacterLorebooksStore((state) => {
        if (characterId === undefined || characterId === null) return EMPTY_IDS
        return state.attachments[toKey(characterId)] ?? EMPTY_IDS
    })

/** Returns the number of characters that currently attach the given lorebook ID. */
export const useLorebookUsageCount = (lorebookId: number | string): number =>
    useCharacterLorebooksStore((state) => {
        const normalized = normalizeLorebookId(lorebookId)
        if (!normalized) return 0
        let count = 0
        for (const ids of Object.values(state.attachments)) {
            if (ids.includes(normalized)) count++
        }
        return count
    })

/** Computes a lookup map of `lorebookId -> characterCount` from an attachment map. */
export const getLorebookUsageCounts = (
    attachments: CharacterLorebookMap
): Record<string, number> => {
    const counts: Record<string, number> = {}
    for (const ids of Object.values(attachments)) {
        const unique = normalizeLorebookIds(ids)
        for (const id of unique) {
            counts[id] = (counts[id] ?? 0) + 1
        }
    }
    return counts
}

const EMPTY_NUMERIC_IDS: number[] = []

/** Returns sorted positive numeric character IDs that currently attach the given lorebook ID. */
export const getAssignedCharacterIds = (
    attachments: CharacterLorebookMap,
    lorebookId?: number | string
): number[] => {
    if (lorebookId === undefined || lorebookId === null) return EMPTY_NUMERIC_IDS
    const normalized = normalizeLorebookId(lorebookId)
    if (!normalized) return EMPTY_NUMERIC_IDS
    const result: number[] = []
    for (const [charKey, ids] of Object.entries(attachments)) {
        if (!ids.includes(normalized)) continue
        const parsed = Number(charKey)
        if (Number.isInteger(parsed) && parsed > 0) {
            result.push(parsed)
        }
    }
    if (result.length === 0) return EMPTY_NUMERIC_IDS
    return result.sort((a, b) => a - b)
}

/** Returns numeric character IDs that currently attach the given lorebook ID, updating reactively. */
export const useLorebookAssignedCharacterIds = (lorebookId?: number | string): number[] => {
    const attachments = useCharacterLorebooksStore((state) => state.attachments)
    if (lorebookId === undefined || lorebookId === null) return EMPTY_NUMERIC_IDS
    const normalized = normalizeLorebookId(lorebookId)
    if (!normalized) return EMPTY_NUMERIC_IDS
    return getAssignedCharacterIds(attachments, normalized)
}

