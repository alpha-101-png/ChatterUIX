import * as DocumentPicker from 'expo-document-picker'
import * as Font from 'expo-font'
import { t } from 'i18next'
import { Alert } from 'react-native'
import { create } from 'zustand'

import { AppDirectory } from '@lib/constants/directories'
import { ChatStyle } from '@lib/state/ChatStyle'
import { Logger } from '@lib/state/Logger'
import {
    copyFile,
    deleteFile,
    directoryExists,
    fileExists,
    fileInfo,
    listFiles,
    makeDirectory,
} from '@lib/utils/File'

export const FONT_PICKER_MIME_TYPES = '*/*'

type CustomFontRuntimeState = {
    customFontLoaded: boolean
    loadedFontFamily: string | null
    fontVersion: number
    setCustomFontReady: (fontFamily: string | null) => void
    setCustomFontLoaded: (loaded: boolean) => void
}

export const useCustomFontRuntime = create<CustomFontRuntimeState>()((set) => ({
    customFontLoaded: false,
    loadedFontFamily: null,
    fontVersion: 0,
    setCustomFontReady: (fontFamily) =>
        set((state) => ({
            customFontLoaded: Boolean(fontFamily),
            loadedFontFamily: fontFamily,
            fontVersion: state.fontVersion + 1,
        })),
    setCustomFontLoaded: (customFontLoaded) =>
        set((state) => ({
            customFontLoaded,
            loadedFontFamily: customFontLoaded ? state.loadedFontFamily : null,
            fontVersion: state.fontVersion + 1,
        })),
}))

export const getCustomFontUri = (filename: string) => `${AppDirectory.Fonts}${filename}`

export const ensureFileUri = (uri: string): string => {
    if (!uri) return uri
    if (uri.startsWith('file:///')) return uri
    if (uri.startsWith('file:/')) return `file:///${uri.replace(/^file:\/+/, '')}`
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(uri) || uri.startsWith('content://')) {
        return uri
    }
    return uri.startsWith('/') ? `file://${uri}` : `file:///${uri}`
}

const extractFontExtension = (nameOrUri: string): '.ttf' | '.otf' | '.ttc' | null => {
    const cleaned = nameOrUri.split(/[?#]/)[0].trim().toLowerCase()
    if (cleaned.endsWith('.ttf')) return '.ttf'
    if (cleaned.endsWith('.otf')) return '.otf'
    if (cleaned.endsWith('.ttc')) return '.ttc'
    return null
}

let lastGeneratedTimestamp = 0
const nextFontTimestamp = (): number => {
    const now = Date.now()
    lastGeneratedTimestamp = now > lastGeneratedTimestamp ? now : lastGeneratedTimestamp + 1
    return lastGeneratedTimestamp
}

const cleanupOlderCustomFonts = (keepFilename?: string, previousFilename?: string | null) => {
    try {
        const filesToDelete = new Set<string>()
        if (directoryExists?.(AppDirectory.Fonts)) {
            for (const filename of listFiles?.(AppDirectory.Fonts) ?? []) {
                if (filename !== keepFilename) {
                    filesToDelete.add(filename)
                }
            }
        }
        if (previousFilename && previousFilename !== keepFilename) {
            filesToDelete.add(previousFilename)
        }
        for (const filename of filesToDelete) {
            deleteFile(getCustomFontUri(filename))
        }
    } catch (error) {
        Logger.warn(`Failed to clean old custom font files: ${String(error)}`)
    }
}

/**
 * Loads the persisted custom font from disk on app startup, falling back to
 * `'default'` cleanly if the file is missing or cannot be loaded.
 */
export const loadSavedCustomFont = async (options?: {
    onlyIfActive?: boolean
}): Promise<boolean> => {
    const store = ChatStyle.useChatStyle
    if (store.persist?.hasHydrated && !store.persist.hasHydrated()) {
        await store.persist.rehydrate()
    }

    const { chatFontPreset, customFontFilename, customFontFamily } = store.getState()
    if (options?.onlyIfActive && chatFontPreset !== 'custom') {
        return false
    }
    if (!customFontFilename) {
        if (chatFontPreset === 'custom') {
            store.getState().setChatFontPreset('default')
        }
        useCustomFontRuntime.getState().setCustomFontReady(null)
        return false
    }

    const fontUri = ensureFileUri(getCustomFontUri(customFontFilename))
    if (!fileExists(fontUri)) {
        Logger.warn('Saved custom chat font file is missing; falling back to default font.')
        store.getState().clearCustomFont()
        useCustomFontRuntime.getState().setCustomFontReady(null)
        return false
    }

    const resolvedFamily =
        customFontFamily ||
        ChatStyle.deriveCustomFontFamily?.(customFontFilename) ||
        ChatStyle.CUSTOM_CHAT_FONT_FAMILY

    try {
        await Font.loadAsync({ [resolvedFamily]: fontUri })
        if (!customFontFamily) {
            store.setState({ customFontFamily: resolvedFamily })
        }
        useCustomFontRuntime.getState().setCustomFontReady(resolvedFamily)
        return true
    } catch (error) {
        Logger.warn(`Failed to load saved custom chat font: ${String(error)}`)
        useCustomFontRuntime.getState().setCustomFontReady(null)
        if (chatFontPreset === 'custom') {
            store.getState().setChatFontPreset('default')
        }
        return false
    }
}

/**
 * Prompts the user to pick a `.ttf`, `.otf`, or `.ttc` font file, copies it into
 * `${documentDirectory}fonts/`, registers it via `Font.loadAsync`, and activates `'custom'`.
 */
export const importCustomFont = async (): Promise<boolean> => {
    let destUri: string | null = null
    try {
        const result = await DocumentPicker.getDocumentAsync({
            copyToCacheDirectory: true,
            type: FONT_PICKER_MIME_TYPES,
        })
        if (result.canceled || !result.assets?.[0]) return false

        const asset = result.assets[0]
        const displayName = asset.name?.trim() || asset.uri.split('/').pop() || 'custom-font'
        const ext = asset.name?.trim()
            ? extractFontExtension(asset.name)
            : extractFontExtension(asset.uri)
        if (!ext) {
            Alert.alert(
                'Unsupported Font File',
                t(
                    'settings.appearance.font.invalidFile',
                    'Please select a valid .ttf or .otf font file.'
                )
            )
            return false
        }

        if (!asset.uri) {
            throw new Error('Selected font file has no readable URI.')
        }

        await makeDirectory(AppDirectory.Fonts)

        const previousFilename = ChatStyle.useChatStyle.getState().customFontFilename
        const timestamp = nextFontTimestamp()
        const targetFilename = `custom-font-${timestamp}${ext}`
        const targetFamily = `ChatterUIXFont_${timestamp}`
        destUri = ensureFileUri(getCustomFontUri(targetFilename))
        const sourceUri = ensureFileUri(asset.uri)

        if (fileExists(destUri)) {
            deleteFile(destUri)
        }

        const copied = await copyFile({ from: sourceUri, to: destUri })
        if (!copied || !fileExists(destUri)) {
            throw new Error(t('common.errors.failedToCopy', 'Failed to copy font file.'))
        }

        const info = fileInfo?.(destUri)
        if (info && (!info.exists || (typeof info.size === 'number' && info.size <= 0))) {
            throw new Error('Copied font file is empty or unreadable.')
        }

        await Font.loadAsync({ [targetFamily]: destUri })

        cleanupOlderCustomFonts(targetFilename, previousFilename)
        ChatStyle.useChatStyle.getState().setCustomFont(targetFilename, displayName, targetFamily)
        useCustomFontRuntime.getState().setCustomFontReady(targetFamily)
        Logger.infoToast(t('settings.appearance.font.imported', 'Custom chat font applied!'))
        return true
    } catch (error) {
        if (destUri && fileExists(destUri)) {
            deleteFile(destUri)
        }
        const message = error instanceof Error ? error.message : String(error)
        Logger.error(`Failed to import custom font: ${message}`)
        Alert.alert('Font Import Failed', message)
        return false
    }
}

/**
 * Deletes the stored custom font file and resets the custom font preset back to `'default'`.
 */
export const removeCustomFont = () => {
    const store = ChatStyle.useChatStyle.getState()
    cleanupOlderCustomFonts(undefined, store.customFontFilename)
    store.clearCustomFont()
    useCustomFontRuntime.getState().setCustomFontReady(null)
}

/**
 * Returns the active React Native `fontFamily` string for chat messages and composer input.
 */
export const useChatFontFamily = (): string | undefined => {
    const chatStyle = ChatStyle.useChatStyle()
    const customFontLoaded = useCustomFontRuntime((state) => state.customFontLoaded)
    const loadedFontFamily = useCustomFontRuntime((state) => state.loadedFontFamily)
    const fontVersion = useCustomFontRuntime((state) => state.fontVersion)
    void fontVersion
    return ChatStyle.resolveChatFontFamily?.(
        chatStyle?.chatFontPreset,
        customFontLoaded,
        chatStyle?.customFontFamily ?? loadedFontFamily
    )
}
