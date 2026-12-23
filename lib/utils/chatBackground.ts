import { clampAvatarBlur, clampAvatarDim } from '@lib/state/BackgroundImage'

export type ResolveChatBackgroundParams = {
    useCharacterAvatar?: boolean
    characterImageId?: number | null
    characterImageUri?: string | null
    avatarLoadFailed?: boolean
    characterBackgroundImage?: number | null
    characterBackgroundUri?: string | null
    globalImage?: string | null
    globalImageUri?: string | null
    avatarBlur?: number
    avatarDim?: number
}

export type ResolvedChatBackground =
    | { kind: 'avatar'; uri: string; blurRadius: number; dimOpacity: number }
    | { kind: 'wallpaper'; uri: string }
    | { kind: 'solid' }

export const hasValidCharacterAvatar = (
    imageId?: number | null,
    imageUri?: string | null
): imageUri is string => {
    return (
        typeof imageId === 'number' &&
        Number.isFinite(imageId) &&
        imageId >= 0 &&
        typeof imageUri === 'string' &&
        imageUri.trim().length > 0
    )
}

/**
 * Resolves chat background layer priority:
 * 1. Character avatar (when toggle is ON and character has a valid, loadable avatar URI)
 * 2. Per-character custom background image (when present)
 * 3. Global custom chat background image (when present)
 * 4. Solid theme background + Ambient Chromatic Glow
 */
export const resolveChatBackground = (
    params: ResolveChatBackgroundParams
): ResolvedChatBackground => {
    if (
        params.useCharacterAvatar &&
        !params.avatarLoadFailed &&
        hasValidCharacterAvatar(params.characterImageId, params.characterImageUri)
    ) {
        return {
            kind: 'avatar',
            uri: params.characterImageUri,
            blurRadius: clampAvatarBlur(params.avatarBlur),
            dimOpacity: clampAvatarDim(params.avatarDim) / 100,
        }
    }

    if (
        typeof params.characterBackgroundImage === 'number' &&
        params.characterBackgroundImage >= 0 &&
        params.characterBackgroundUri?.trim()
    ) {
        return { kind: 'wallpaper', uri: params.characterBackgroundUri }
    }

    if (params.globalImage?.trim() && params.globalImageUri?.trim()) {
        return { kind: 'wallpaper', uri: params.globalImageUri }
    }

    return { kind: 'solid' }
}
