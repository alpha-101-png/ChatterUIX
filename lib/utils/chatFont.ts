import { getDocumentAsync } from 'expo-document-picker'
import * as Font from 'expo-font'
import { t } from 'i18next'
import { create } from 'zustand'

import { AppDirectory } from '@lib/constants/directories'
import { ChatStyle } from '@lib/state/ChatStyle'
import { Logger } from '@lib/state/Logger'
import { copyFile, deleteFile, fileExists, makeDirectory } from '@lib/utils/File'

export const FONT_PICKER_MIME_TYPES = [
    'font/ttf',
    'font/otf',
    'font/sfnt',
    'application/font-sfnt',
    'application/x-font-ttf',
    'application/x-font-opentype',
    'application/vnd.ms-opentype',
    'font/*',
]

type CustomFontRuntimeState = {
    customFontLoaded: boolean
    setCustomFontLoaded: (loaded: boolean) => void
}

export const useCustomFontRuntime = create<CustomFontRuntimeState>()((set) => ({
    customFontLoaded: false,
    setCustomFontLoaded: (customFontLoaded) => set({ customFontLoaded }),
}))

export const getCustomFontUri = (filename: string) => `${AppDirectory.Fonts}${filename}`

const extractFontExtension = (nameOrUri: string): '.ttf' | '.otf' | null => {
    const cleaned = nameOrUri.split(/[?#]/)[0].toLowerCase()
    if (cleaned.endsWith('.ttf')) return '.ttf'
    if (cleaned.endsWith('.otf')) return '.otf'
    return null
}

/**
 * Loads the persisted custom font from disk on app startup, falling back to
 * `'default'` cleanly if the file is missing or cannot be loaded.
 */
export const loadSavedCustomFont = async (): Promise<boolean> => {
    const store = ChatStyle.useChatStyle
    if (store.persist?.hasHydrated && !store.persist.hasHydrated()) {
        await store.persist.rehydrate()
    }

    const { chatFontPreset, customFontFilename } = store.getState()
    if (!customFontFilename) {
        if (chatFontPreset === 'custom') {
            store.getState().setChatFontPreset('default')
        }
        useCustomFontRuntime.getState().setCustomFontLoaded(false)
        return false
    }

    const fontUri = getCustomFontUri(customFontFilename)
    if (!fileExists(fontUri)) {
        Logger.warn('Saved custom chat font file is missing; falling back to default font.')
        store.getState().clearCustomFont()
        useCustomFontRuntime.getState().setCustomFontLoaded(false)
        return false
    }

    try {
        await Font.loadAsync({ [ChatStyle.CUSTOM_CHAT_FONT_FAMILY]: fontUri })
        useCustomFontRuntime.getState().setCustomFontLoaded(true)
        return true
    } catch (error) {
        Logger.warn(`Failed to load saved custom chat font: ${String(error)}`)
        useCustomFontRuntime.getState().setCustomFontLoaded(false)
        if (chatFontPreset === 'custom') {
            store.getState().setChatFontPreset('default')
        }
        return false
    }
}

/**
 * Prompts the user to pick a `.ttf` or `.otf` font file, copies it into
 * `${documentDirectory}fonts/`, registers it via `Font.loadAsync`, and activates `'custom'`.
 */
export const importCustomFont = async (): Promise<boolean> => {
    try {
        const result = await getDocumentAsync({
            copyToCacheDirectory: true,
            type: FONT_PICKER_MIME_TYPES,
        })
        if (result.canceled || !result.assets?.[0]) return false

        const asset = result.assets[0]
        const displayName = asset.name || asset.uri.split('/').pop() || 'custom-font'
        const ext = extractFontExtension(displayName) ?? extractFontExtension(asset.uri)
        if (!ext) {
            Logger.errorToast(
                t(
                    'settings.appearance.font.invalidFile',
                    'Please select a valid .ttf or .otf font file.'
                )
            )
            return false
        }

        await makeDirectory(AppDirectory.Fonts)

        const targetFilename = `custom-chat-font${ext}`
        const destUri = getCustomFontUri(targetFilename)
        const previousFilename = ChatStyle.useChatStyle.getState().customFontFilename

        if (fileExists(destUri)) {
            deleteFile(destUri)
        }

        const copied = await copyFile({ from: asset.uri, to: destUri })
        if (!copied) {
            deleteFile(destUri)
            if (previousFilename === targetFilename) {
                ChatStyle.useChatStyle.getState().clearCustomFont()
                useCustomFontRuntime.getState().setCustomFontLoaded(false)
            }
            Logger.errorToast(t('common.errors.failedToCopy'))
            return false
        }

        try {
            await Font.loadAsync({ [ChatStyle.CUSTOM_CHAT_FONT_FAMILY]: destUri })
        } catch (error) {
            deleteFile(destUri)
            if (previousFilename === targetFilename) {
                ChatStyle.useChatStyle.getState().clearCustomFont()
                useCustomFontRuntime.getState().setCustomFontLoaded(false)
            }
            Logger.error(`Failed to register custom font: ${String(error)}`)
            Logger.errorToast(
                t('settings.appearance.font.loadFailed', 'Could not load the selected font file.')
            )
            return false
        }

        if (previousFilename && previousFilename !== targetFilename) {
            deleteFile(getCustomFontUri(previousFilename))
        }

        ChatStyle.useChatStyle.getState().setCustomFont(targetFilename, displayName)
        useCustomFontRuntime.getState().setCustomFontLoaded(true)
        Logger.infoToast(t('settings.appearance.font.imported', 'Custom chat font applied!'))
        return true
    } catch (error) {
        Logger.error(`Failed to import custom font: ${String(error)}`)
        Logger.errorToast(
            t('settings.appearance.font.loadFailed', 'Could not load the selected font file.')
        )
        return false
    }
}

/**
 * Deletes the stored custom font file and resets the custom font preset back to `'default'`.
 */
export const removeCustomFont = () => {
    const store = ChatStyle.useChatStyle.getState()
    if (store.customFontFilename) {
        deleteFile(getCustomFontUri(store.customFontFilename))
    }
    store.clearCustomFont()
    useCustomFontRuntime.getState().setCustomFontLoaded(false)
}

/**
 * Returns the active React Native `fontFamily` string for chat messages and composer input.
 */
export const useChatFontFamily = (): string | undefined => {
    const chatStyle = ChatStyle.useChatStyle()
    const customFontLoaded = useCustomFontRuntime((state) => state.customFontLoaded)
    return ChatStyle.resolveChatFontFamily?.(chatStyle?.chatFontPreset, customFontLoaded)
}
