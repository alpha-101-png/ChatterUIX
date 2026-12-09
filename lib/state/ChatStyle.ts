import { Platform } from 'react-native'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { Storage } from '@lib/constants/storageKeys'
import { createMMKVStorage } from '@lib/storage/MMKV'

export namespace ChatStyle {
    export const WEIGHTS = ['thin', 'normal', 'bold', 'bolder'] as const
    export const SIZES = ['s', 'm', 'l', 'xl', '2xl'] as const
    export const FONT_PRESETS = ['default', 'sans', 'serif', 'mono', 'custom'] as const
    export const CUSTOM_CHAT_FONT_FAMILY = 'ChatterUIXCustomFont'
    export const MIN_FONT_SIZE = 8
    export type TextWeight = (typeof WEIGHTS)[number]
    export type FontSize = (typeof SIZES)[number]
    export type ChatFontPreset = (typeof FONT_PRESETS)[number]

    export const sizeModifierMap: Record<FontSize, number> = {
        s: -2,
        m: 0,
        l: 2,
        xl: 4,
        '2xl': 6,
    }

    export const weightModifierMap: Record<TextWeight, number> = {
        thin: -100,
        normal: 0,
        bold: 100,
        bolder: 200,
    }

    export const deriveCustomFontFamily = (filename: string | null | undefined): string | null => {
        if (!filename) return null
        const match = /^custom-font-(\d+)\./i.exec(filename)
        return match ? `ChatterUIXFont_${match[1]}` : CUSTOM_CHAT_FONT_FAMILY
    }

    export const resolveChatFontFamily = (
        preset: ChatFontPreset | undefined,
        customFontLoaded: boolean,
        customFontFamily?: string | null
    ): string | undefined => {
        switch (preset) {
            case 'sans':
                return Platform.select({
                    ios: 'Avenir Next',
                    android: 'sans-serif',
                    default: 'sans-serif',
                })
            case 'serif':
                return Platform.select({
                    ios: 'Georgia',
                    android: 'serif',
                    default: 'serif',
                })
            case 'mono':
                return Platform.select({
                    ios: 'Menlo',
                    android: 'monospace',
                    default: 'monospace',
                })
            case 'custom':
                return customFontLoaded
                    ? customFontFamily || CUSTOM_CHAT_FONT_FAMILY
                    : undefined
            case 'default':
            default:
                return undefined
        }
    }

    type ChatTextStyleStateProps = {
        textWeight: TextWeight
        fontSize: FontSize
        chatFontPreset: ChatFontPreset
        customFontFilename: string | null
        customFontDisplayName: string | null
        customFontFamily: string | null
        setTextWeight: (mode: TextWeight) => void
        setFontSize: (size: FontSize) => void
        setChatFontPreset: (preset: ChatFontPreset) => void
        setCustomFont: (
            filename: string | null,
            displayName: string | null,
            fontFamily?: string | null
        ) => void
        clearCustomFont: () => void
        getModifiedFontSize: (size: number) => number
    }

    export const useChatStyle = create<ChatTextStyleStateProps>()(
        persist(
            (set, get) => ({
                textWeight: 'normal',
                fontSize: 'm',
                chatFontPreset: 'default',
                customFontFilename: null,
                customFontDisplayName: null,
                customFontFamily: null,
                setTextWeight: (textWeight) => set({ textWeight }),
                setFontSize: (fontSize) => set({ fontSize }),
                setChatFontPreset: (chatFontPreset) => set({ chatFontPreset }),
                setCustomFont: (customFontFilename, customFontDisplayName, customFontFamily) =>
                    set({
                        customFontFilename,
                        customFontDisplayName,
                        customFontFamily: customFontFilename
                            ? customFontFamily ?? deriveCustomFontFamily(customFontFilename)
                            : null,
                        chatFontPreset: customFontFilename ? 'custom' : get().chatFontPreset,
                    }),
                clearCustomFont: () =>
                    set((state) => ({
                        customFontFilename: null,
                        customFontDisplayName: null,
                        customFontFamily: null,
                        chatFontPreset:
                            state.chatFontPreset === 'custom' ? 'default' : state.chatFontPreset,
                    })),
                getModifiedFontSize: (size) => {
                    return Math.max(MIN_FONT_SIZE, sizeModifierMap?.[get().fontSize] ?? 0 + size)
                },
            }),
            {
                name: Storage.ChatStyle,
                storage: createMMKVStorage(),
                version: 3,
                partialize: (state) => ({
                    textWeight: state.textWeight,
                    fontSize: state.fontSize,
                    chatFontPreset: state.chatFontPreset,
                    customFontFilename: state.customFontFilename,
                    customFontDisplayName: state.customFontDisplayName,
                    customFontFamily: state.customFontFamily,
                }),
                migrate: (persistedState, version) => {
                    const state =
                        persistedState && typeof persistedState === 'object'
                            ? (persistedState as Record<string, unknown>)
                            : {}
                    if (version < 3) {
                        const customFontFilename =
                            (state.customFontFilename as string | null | undefined) ?? null
                        const existingFamily =
                            typeof state.customFontFamily === 'string' && state.customFontFamily
                                ? state.customFontFamily
                                : null
                        return {
                            ...state,
                            chatFontPreset:
                                (state.chatFontPreset as ChatFontPreset | undefined) ?? 'default',
                            customFontFilename,
                            customFontDisplayName:
                                (state.customFontDisplayName as string | null | undefined) ?? null,
                            customFontFamily:
                                existingFamily ?? deriveCustomFontFamily(customFontFilename),
                        }
                    }
                    return state
                },
            }
        )
    )
}
