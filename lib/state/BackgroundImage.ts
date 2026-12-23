import { randomUUID } from 'expo-crypto'
import { getDocumentAsync } from 'expo-document-picker'
import { t } from 'i18next'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { Storage } from '@lib/constants/storageKeys'
import { createMMKVStorage } from '@lib/storage/MMKV'
import { AppDirectory, copyFile, deleteFile } from '@lib/utils/File'

import { Logger } from './Logger'

export const DEFAULT_AVATAR_BLUR = 12
export const DEFAULT_AVATAR_DIM = 50
export const AVATAR_BLUR_MIN = 0
export const AVATAR_BLUR_MAX = 25
export const AVATAR_DIM_MIN = 0
export const AVATAR_DIM_MAX = 80

export const clampAvatarBlur = (value: number | undefined): number => {
    const safe = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_AVATAR_BLUR
    return Math.min(AVATAR_BLUR_MAX, Math.max(AVATAR_BLUR_MIN, Math.round(safe)))
}

export const clampAvatarDim = (value: number | undefined): number => {
    const safe = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_AVATAR_DIM
    return Math.min(AVATAR_DIM_MAX, Math.max(AVATAR_DIM_MIN, Math.round(safe)))
}

type BackgroundImageStateProps = {
    image?: string
    avatarBlur: number
    avatarDim: number
    setAvatarBlur: (blur: number) => void
    setAvatarDim: (dim: number) => void
    importImage: () => Promise<void>
    removeImage: () => void
}

export const useBackgroundStore = create<BackgroundImageStateProps>()(
    persist(
        (set, get) => ({
            image: undefined,
            avatarBlur: DEFAULT_AVATAR_BLUR,
            avatarDim: DEFAULT_AVATAR_DIM,
            setAvatarBlur: (blur) => set({ avatarBlur: clampAvatarBlur(blur) }),
            setAvatarDim: (dim) => set({ avatarDim: clampAvatarDim(dim) }),

            importImage: async () => {
                try {
                    const result = await getDocumentAsync({
                        copyToCacheDirectory: true,
                        type: 'image/*',
                    })
                    if (result.canceled) return
                    const uri = result.assets[0].uri
                    const name = `background-${randomUUID()}-${result.assets[0].name}`
                    const path = AppDirectory.Assets + name
                    if (!(await copyFile({ from: uri, to: path }))) {
                        deleteFile(path)
                        Logger.errorToast(t('common.errors.failedToCopy'))
                        return
                    }
                    const previousImage = get().image
                    set({ image: name })
                    if (previousImage) deleteFile(AppDirectory.Assets + previousImage)
                    Logger.infoToast(t('common.messages.successfullyImported'))
                } catch (e) {
                    Logger.error('Something went wrong with importing: ' + e)
                }
            },
            removeImage: () => {
                const imageName = get().image
                if (imageName) deleteFile(AppDirectory.Assets + imageName)
                set({ image: undefined })
                Logger.warnToast(t('settings.style.messages.backgroundDeleted'))
            },
        }),
        {
            name: Storage.BackgroundImage,
            partialize: (state) => ({
                image: state.image,
                avatarBlur: state.avatarBlur,
                avatarDim: state.avatarDim,
            }),
            storage: createMMKVStorage(),
            version: 1,
        }
    )
)
