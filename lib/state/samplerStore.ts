import { getDocumentAsync } from 'expo-document-picker'
import { t } from 'i18next'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useShallow } from 'zustand/react/shallow'

import {
    defaultSamplerConfig,
    SamplerConfigData,
    SamplerID,
    Samplers,
} from '@lib/constants/SamplerData'
import { Storage } from '@lib/constants/storageKeys'
import { Logger } from '@lib/state/Logger'
import { createMMKVStorage } from '@lib/storage/MMKV'
import { readStringAsync } from '@lib/utils/File'

import { CharacterLinks } from './characters/links'

export type SamplerConfig = {
    id: number
    name: string
    data: SamplerConfigData
}

type SamplerStore = {
    currentConfigId: number
    nextConfigId: number
    configList: SamplerConfig[]
    updateCurrentConfig: (preset: SamplerConfig) => void
    addSamplerConfig: (preset: Omit<SamplerConfig, 'id'>) => number | undefined
    deleteSamplerConfig: (id: number) => Promise<void>
    setCurrentConfig: (id: number) => void
    fixConfigs: () => void
}

type PersistedSamplerStore = Pick<SamplerStore, 'configList' | 'currentConfigId' | 'nextConfigId'>
type LegacySamplerStore = {
    configList: Omit<SamplerConfig, 'id'>[]
    currentConfigIndex: number
}

export const migrateSamplerStore = (persistedState: unknown, version: number) => {
    let state = persistedState
    // Version 2 replaces array positions with stable IDs, matching the SQLite
    // character-link migration's legacy index + 1 mapping.
    if (version < 2) {
        const legacy = state as LegacySamplerStore
        const rawList = Array.isArray(legacy?.configList) ? legacy.configList : []
        const configList = rawList.map((config, index) => ({
            ...config,
            id: index + 1,
            data: fixSamplerConfig({ ...(config?.data ?? {}) } as SamplerConfigData),
        }))
        if (configList.length === 0) {
            configList.push({ id: 1, name: 'Default', data: { ...defaultSamplerConfig } })
        }
        state = {
            configList: configList,
            currentConfigId: configList[legacy?.currentConfigIndex]?.id ?? configList[0].id,
            nextConfigId: configList.length + 1,
        }
    } else if (
        state &&
        typeof state === 'object' &&
        Array.isArray((state as PersistedSamplerStore).configList)
    ) {
        const typedState = state as PersistedSamplerStore
        state = {
            ...typedState,
            configList: typedState.configList.map((config) => ({
                ...config,
                data: fixSamplerConfig({ ...(config?.data ?? {}) } as SamplerConfigData),
            })),
        }
    }
    return state as PersistedSamplerStore
}

export const useSamplerStore = create<SamplerStore>()(
    persist(
        (set, get) => ({
            currentConfigId: 1,
            nextConfigId: 2,
            configList: [{ id: 1, name: 'Default', data: { ...defaultSamplerConfig } }],
            addSamplerConfig: (config) => {
                if (get().configList.some((item) => item.name === config.name)) {
                    Logger.errorToast(t('sampler.toast.exists', { name: config.name }))
                    return
                }
                const id = get().nextConfigId
                const data = fixSamplerConfig({ ...config.data })
                set((state) => ({
                    configList: [...state.configList, { ...config, data, id }],
                    currentConfigId: id,
                    nextConfigId: id + 1,
                }))
                return id
            },
            deleteSamplerConfig: async (id) => {
                if (!get().configList.some((config) => config.id === id)) return
                if (get().configList.length === 1) {
                    Logger.errorToast(t('sampler.toast.lastconfig'))
                    return
                }
                await CharacterLinks.db.delete.linksByTarget({
                    type: 'sampler_id',
                    value: id,
                })
                set((state) => {
                    const configList = state.configList.filter((config) => config.id !== id)
                    return {
                        configList: configList,
                        currentConfigId:
                            state.currentConfigId === id ? configList[0].id : state.currentConfigId,
                    }
                })
            },
            setCurrentConfig: (id) => {
                if (get().configList.some((config) => config.id === id)) {
                    set({ currentConfigId: id })
                }
            },
            updateCurrentConfig: (config) => {
                set((state) => ({
                    configList: state.configList.map((item) =>
                        item.id === state.currentConfigId ? { ...config, id: item.id } : item
                    ),
                }))
            },
            fixConfigs: () => {
                set((state) => ({
                    configList: state.configList.map((config) => ({
                        ...config,
                        data: fixSamplerConfig({ ...config.data }),
                    })),
                }))
            },
        }),
        {
            name: Storage.Samplers,
            storage: createMMKVStorage(),
            version: 2,
            partialize: (state) => ({
                configList: state.configList,
                currentConfigId: state.currentConfigId,
                nextConfigId: state.nextConfigId,
            }),
            migrate: migrateSamplerStore,
            onRehydrateStorage: () => (state) => {
                state?.fixConfigs()
            },
        }
    )
)

export const useSamplers = () => {
    const state = useSamplerStore(
        useShallow((state) => ({
            currentConfigId: state.currentConfigId,
            configList: state.configList,
            addSamplerConfig: state.addSamplerConfig,
            deleteSamplerConfig: state.deleteSamplerConfig,
            changeConfig: state.setCurrentConfig,
            updateCurrentConfig: state.updateCurrentConfig,
        }))
    )
    const currentConfig = state.configList.find((config) => config.id === state.currentConfigId)!
    return { ...state, currentConfig }
}

export function getCurrentSampler() {
    const { configList, currentConfigId } = useSamplerStore.getState()
    return configList.find((config) => config.id === currentConfigId)!.data
}

export function useCurrentSampler(): SamplerConfig | undefined {
    return useSamplerStore((state) =>
        state.configList.find((config) => config.id === state.currentConfigId)
    )
}

export function parseImportedSamplerConfig(rawJson: string): SamplerConfigData {
    const parsed: unknown = JSON.parse(rawJson)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid sampler preset JSON')
    }
    return fixSamplerConfig({ ...(parsed as SamplerConfigData) })
}

export async function importConfigFile(): Promise<Omit<SamplerConfig, 'id'> | undefined> {
    try {
        const result = await getDocumentAsync({ type: ['application/*'] })
        if (
            result.canceled ||
            (!result.assets[0].name.endsWith('json') && !result.assets[0].name.endsWith('settings'))
        ) {
            Logger.errorToast(t('common.errors.invalidFileType'))
            return
        }
        const {
            assets: [asset],
        } = result
        const name = asset.name.replace(`.json`, '').replace('.settings', '').replace(' ', '_')
        const data = await readStringAsync(asset.uri)

        return { data: parseImportedSamplerConfig(data), name: name }
    } catch (e) {
        Logger.errorToast(t('sampler.toast.failedToImport'), e)
    }
}

export function fixSamplerConfig(config: Partial<SamplerConfigData>): SamplerConfigData {
    const fixed = { ...config } as SamplerConfigData
    const defaultKeys = Object.values(SamplerID) as SamplerID[]
    let samekeys = true
    defaultKeys.forEach((key) => {
        if (key === SamplerID.SEED && typeof fixed[key] === 'string') {
            const parsedSeed = parseInt(fixed[key], 10)
            fixed[key] = Number.isNaN(parsedSeed)
                ? (Samplers[SamplerID.SEED].values.default as number)
                : parsedSeed
        }
        if (
            key === SamplerID.REPETITION_PENALTY &&
            (fixed[key] === undefined || fixed[key] === null) &&
            typeof (fixed as Record<string, unknown>).repetition_penalty === 'number'
        ) {
            fixed[key] = (fixed as Record<string, unknown>).repetition_penalty as number
            samekeys = false
            return
        }
        if (
            Object.prototype.hasOwnProperty.call(fixed, key) &&
            fixed[key] !== undefined &&
            fixed[key] !== null
        ) {
            return
        }
        const data = Samplers[key].values.default
        //@ts-expect-error needs more coercion, but probably fine
        fixed[key] = data
        samekeys = false
        Logger.debug(`Sampler Config was missing field: ${key}`)
    })
    if (fixed.enabledSamplers !== undefined) {
        if (
            typeof fixed.enabledSamplers === 'object' &&
            fixed.enabledSamplers !== null &&
            !Array.isArray(fixed.enabledSamplers)
        ) {
            fixed.enabledSamplers = Object.fromEntries(
                Object.entries(fixed.enabledSamplers).filter(
                    ([, enabled]) => typeof enabled === 'boolean'
                )
            )
        } else {
            delete fixed.enabledSamplers
            samekeys = false
        }
    }
    if (!samekeys) Logger.warn(`Sampler Config had missing fields and was fixed!`)
    return fixed
}
