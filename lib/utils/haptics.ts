import * as Haptics from 'expo-haptics'

import { AppSettings, AppSettingsDefault } from '@lib/constants/appSettings'

const readHapticSetting = (): boolean | undefined => {
    try {
        const { mmkv } = require('@lib/storage/MMKV') as {
            mmkv?: { getBoolean?: (key: string) => boolean | undefined }
        }
        return mmkv?.getBoolean?.(AppSettings.HapticFeedbackEnabled)
    } catch {
        return undefined
    }
}

/**
 * Returns whether tactile haptic feedback is enabled in user preferences (defaults to `true`).
 */
export const isHapticFeedbackEnabled = (): boolean => {
    return readHapticSetting() ?? AppSettingsDefault[AppSettings.HapticFeedbackEnabled]
}

/**
 * Triggers a light selection haptic when `hapticFeedbackEnabled` is active.
 */
export const triggerSelectionHaptic = (): void => {
    if (!isHapticFeedbackEnabled()) return
    if (typeof Haptics.selectionAsync === 'function') {
        void Haptics.selectionAsync().catch(() => {})
    }
}

/**
 * Triggers a subtle light impact haptic when `hapticFeedbackEnabled` is active.
 */
export const triggerLightImpactHaptic = (): void => {
    if (!isHapticFeedbackEnabled()) return
    if (typeof Haptics.impactAsync === 'function') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    }
}
