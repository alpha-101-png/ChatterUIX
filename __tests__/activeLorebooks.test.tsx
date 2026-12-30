import React, { act } from 'react'

import type { LorebookType } from '../db/schema'
import {
    hasRouteInNavigationState,
    useActiveLorebooks,
    type NavigationStateLike,
} from '../lib/state/lorebooks/active'
import { useCharacterLorebooksStore } from '../lib/state/lorebooks/attachments'

const mockMMKV = new Map<string, string | boolean>()

type DbChangeEvent = { databaseFilePath: string; tableName: string; rowId: number }
let mockDbListeners = new Set<(event: DbChangeEvent) => void>()

let mockLorebookRows: LorebookType[] = [
    {
        id: 1,
        name: 'Arcane Codex',
        description: '',
        scan_depth: null,
        token_budget: 200,
        recursive_scanning: false,
        active: false,
    },
    {
        id: 2,
        name: 'City Guide',
        description: '',
        scan_depth: null,
        token_budget: 150,
        recursive_scanning: false,
        active: false,
    },
    {
        id: 3,
        name: 'Dragon Bestiary',
        description: '',
        scan_depth: null,
        token_budget: 300,
        recursive_scanning: false,
        active: true,
    },
]

const mockExecuteList = jest.fn(async () => mockLorebookRows.map((row) => ({ ...row })))
const mockSyncList = jest.fn(() => mockLorebookRows.map((row) => ({ ...row })))

let mockPathname = '/'
let mockRootNavState: NavigationStateLike | undefined
const mockNavSubscribers = new Set<() => void>()

const setNavigation = (pathname: string, state: NavigationStateLike | undefined) => {
    mockPathname = pathname
    mockRootNavState = state
    mockNavSubscribers.forEach((notify) => notify())
}

const makeExpoRootState = (innerRouteNames: string[], innerIndex = innerRouteNames.length - 1) => ({
    index: 0,
    routes: [
        {
            name: '__root',
            state: {
                index: innerIndex,
                routes: innerRouteNames.map((name) => ({ name })),
            },
        },
    ],
})

const mockChatListeners = new Set<() => void>()
const mockCharListeners = new Set<() => void>()
let mockChatState: { id?: number } = { id: undefined }
let mockCharacterState: { id?: number } = { id: undefined }

const setMockChatId = (id?: number) => {
    mockChatState = { id }
    mockChatListeners.forEach((notify) => notify())
}
const setMockCharacterId = (id?: number) => {
    mockCharacterState = { id }
    mockCharListeners.forEach((notify) => notify())
}

jest.mock('expo-sqlite', () => ({
    addDatabaseChangeListener: (listener: (event: DbChangeEvent) => void) => {
        mockDbListeners.add(listener)
        return {
            remove: () => {
                mockDbListeners.delete(listener)
            },
        }
    },
}))

jest.mock('../db/db', () => ({
    sqliteDB: { databasePath: '/mock/db.db' },
    db: {},
}))

jest.mock('../lib/storage/MMKV', () => ({
    mmkv: {
        getBoolean: (key: string) => {
            const val = mockMMKV.get(key)
            return typeof val === 'boolean' ? val : undefined
        },
        getString: (key: string) => {
            const val = mockMMKV.get(key)
            return typeof val === 'string' ? val : undefined
        },
        set: (key: string, val: string | boolean) => mockMMKV.set(key, val),
        remove: (key: string) => mockMMKV.delete(key),
    },
    createMMKVStorage: () => ({
        getItem: (key: string) => {
            const val = mockMMKV.get(key)
            return typeof val === 'string' ? val : null
        },
        setItem: (key: string, val: string) => mockMMKV.set(key, val),
        removeItem: (key: string) => mockMMKV.delete(key),
    }),
}))

jest.mock('expo-router', () => ({
    usePathname: () => {
        const ReactMod = require('react')
        return ReactMod.useSyncExternalStore(
            (cb: () => void) => {
                mockNavSubscribers.add(cb)
                return () => mockNavSubscribers.delete(cb)
            },
            () => mockPathname,
            () => mockPathname
        )
    },
    useRootNavigationState: () => mockRootNavState,
}))

jest.mock('../lib/state/chat', () => ({
    Chats: {
        useChatState: (selector: (s: { id?: number }) => unknown) => {
            const ReactMod = require('react')
            const state = ReactMod.useSyncExternalStore(
                (cb: () => void) => {
                    mockChatListeners.add(cb)
                    return () => mockChatListeners.delete(cb)
                },
                () => mockChatState,
                () => mockChatState
            )
            return selector(state)
        },
    },
}))

jest.mock('../lib/state/characters', () => ({
    Characters: {
        useCharacterState: (selector: (s: { id?: number }) => unknown) => {
            const ReactMod = require('react')
            const state = ReactMod.useSyncExternalStore(
                (cb: () => void) => {
                    mockCharListeners.add(cb)
                    return () => mockCharListeners.delete(cb)
                },
                () => mockCharacterState,
                () => mockCharacterState
            )
            return selector(state)
        },
    },
}))

jest.mock('../lib/state/lorebooks/db', () => ({
    db: {
        live: {
            lorebookList: () => ({
                then: (
                    onFulfilled?: ((value: LorebookType[]) => unknown) | null,
                    onRejected?: ((reason: unknown) => unknown) | null
                ) => mockExecuteList().then(onFulfilled ?? undefined, onRejected ?? undefined),
                sync: () => mockSyncList(),
            }),
        },
    },
}))

const { create } = require('react-test-renderer')
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const emitLorebooksChanged = (rowId: number) => {
    mockDbListeners.forEach((listener) =>
        listener({ databaseFilePath: '/mock/db.db', tableName: 'lorebooks', rowId })
    )
}

const flushMicrotasks = async () => {
    await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
    })
}

beforeEach(() => {
    jest.clearAllMocks()
    mockMMKV.clear()
    mockDbListeners.clear()
    mockNavSubscribers.clear()
    mockChatListeners.clear()
    mockCharListeners.clear()
    mockLorebookRows = [
        {
            id: 1,
            name: 'Arcane Codex',
            description: '',
            scan_depth: null,
            token_budget: 200,
            recursive_scanning: false,
            active: false,
        },
        {
            id: 2,
            name: 'City Guide',
            description: '',
            scan_depth: null,
            token_budget: 150,
            recursive_scanning: false,
            active: false,
        },
        {
            id: 3,
            name: 'Dragon Bestiary',
            description: '',
            scan_depth: null,
            token_budget: 300,
            recursive_scanning: false,
            active: true,
        },
    ]
    mockPathname = '/'
    mockRootNavState = makeExpoRootState(['index'])
    mockChatState = { id: undefined }
    mockCharacterState = { id: undefined }
    useCharacterLorebooksStore.setState({ attachments: {} })
})

describe('hasRouteInNavigationState', () => {
    test('detects nested Expo Router __root stack routes without false positives', () => {
        expect(hasRouteInNavigationState(undefined, 'chat')).toBe(false)
        expect(hasRouteInNavigationState(makeExpoRootState(['index']), 'chat')).toBe(false)
        expect(
            hasRouteInNavigationState(makeExpoRootState(['index', 'lorebooks/index']), 'chat')
        ).toBe(false)
        expect(hasRouteInNavigationState(makeExpoRootState(['index', 'chat']), 'chat')).toBe(true)
        expect(
            hasRouteInNavigationState(
                makeExpoRootState(['index', 'chat', 'lorebooks/index'], 2),
                'chat'
            )
        ).toBe(true)
        expect(
            hasRouteInNavigationState(
                makeExpoRootState(['index', 'chat', 'lorebooks/info'], 2),
                'chat'
            )
        ).toBe(true)
        // Outer __root stack pointing to +not-found does not count an inactive __root chat stack.
        expect(
            hasRouteInNavigationState(
                {
                    index: 1,
                    routes: [
                        {
                            name: '__root',
                            state: { index: 1, routes: [{ name: 'index' }, { name: 'chat' }] },
                        },
                        { name: '+not-found' },
                    ],
                },
                'chat'
            )
        ).toBe(false)
    })
})

describe('useActiveLorebooks with real useLiveQueryAsync and Expo Router __root state', () => {
    test('returns [] on Home with stale IDs, loads on open chat, stays active on /lorebooks, reacts to attach/detach/rename/delete, and clears back on Home', async () => {
        let latest!: ReturnType<typeof useActiveLorebooks>
        function Probe() {
            latest = useActiveLorebooks()
            return null
        }

        // Start on Home with stale chatId/characterId and persisted attachments.
        setMockChatId(42)
        setMockCharacterId(7)
        useCharacterLorebooksStore.setState({ attachments: { '7': ['2', '1'] } })
        setNavigation('/', makeExpoRootState(['index']))

        let renderer!: ReturnType<typeof create>
        await act(async () => {
            renderer = create(<Probe />)
        })
        await flushMicrotasks()

        expect(latest.hasOpenChat).toBe(false)
        expect(latest.activeIds).toEqual([])
        expect(latest.activeLorebooks).toEqual([])
        expect(mockExecuteList).not.toHaveBeenCalled()

        // Navigate into open chat: real useLiveQueryAsync enables and resolves active lorebooks in order.
        await act(async () => {
            setNavigation('/chat', makeExpoRootState(['index', 'chat']))
        })
        await flushMicrotasks()

        expect(latest.hasOpenChat).toBe(true)
        expect(latest.activeIds).toEqual(['2', '1'])
        expect(latest.activeLorebooks.map((b) => [b.id, b.name])).toEqual([
            [2, 'City Guide'],
            [1, 'Arcane Codex'],
        ])
        expect(mockExecuteList).toHaveBeenCalledTimes(1)

        // Push /lorebooks from inside the open chat: chat remains beneath it in __root.state.routes.
        await act(async () => {
            setNavigation(
                '/lorebooks',
                makeExpoRootState(['index', 'chat', 'lorebooks/index'], 2)
            )
        })
        await flushMicrotasks()

        expect(latest.hasOpenChat).toBe(true)
        expect(latest.activeIds).toEqual(['2', '1'])
        expect(latest.activeLorebooks.map((b) => b.id)).toEqual([2, 1])

        // Attach book 3 and detach book 1.
        await act(async () => {
            useCharacterLorebooksStore.getState().attach(7, 3)
            useCharacterLorebooksStore.getState().detach(7, 1)
        })
        expect(latest.activeIds).toEqual(['2', '3'])
        expect(latest.activeLorebooks.map((b) => b.id)).toEqual([2, 3])

        // Rename book 2 in SQLite and emit change event -> watch refreshes live query.
        mockLorebookRows = mockLorebookRows.map((row) =>
            row.id === 2 ? { ...row, name: 'City Guide Revised' } : row
        )
        await act(async () => {
            emitLorebooksChanged(2)
        })
        await flushMicrotasks()

        expect(latest.activeLorebooks.map((b) => b.name)).toEqual([
            'City Guide Revised',
            'Dragon Bestiary',
        ])

        // Delete book 2 (DB row removed + pruneLorebook).
        mockLorebookRows = mockLorebookRows.filter((row) => row.id !== 2)
        await act(async () => {
            useCharacterLorebooksStore.getState().pruneLorebook(2)
            emitLorebooksChanged(2)
        })
        await flushMicrotasks()

        expect(latest.activeIds).toEqual(['3'])
        expect(latest.activeLorebooks.map((b) => b.id)).toEqual([3])

        // Detach last lorebook while chat remains open -> empty list, hasOpenChat still true.
        await act(async () => {
            useCharacterLorebooksStore.getState().detach(7, 3)
        })
        expect(latest.hasOpenChat).toBe(true)
        expect(latest.activeIds).toEqual([])
        expect(latest.activeLorebooks).toEqual([])

        // Re-attach, then back out to Home leaving stale chatId/characterId in Zustand -> must clear to [].
        await act(async () => {
            useCharacterLorebooksStore.getState().attach(7, 3)
        })
        await flushMicrotasks()
        expect(latest.activeLorebooks.map((b) => b.id)).toEqual([3])

        await act(async () => {
            setNavigation('/', makeExpoRootState(['index']))
        })
        await flushMicrotasks()

        expect(latest.hasOpenChat).toBe(false)
        expect(latest.activeIds).toEqual([])
        expect(latest.activeLorebooks).toEqual([])

        await act(async () => {
            renderer.unmount()
        })
    })
})
