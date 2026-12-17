import type { ViewStyle } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'

import { AppSettings, AppSettingsDefault } from '@lib/constants/appSettings'
import { Theme } from '@lib/theme/ThemeManager'
import {
    TRANSPARENT_SURFACE_STYLE,
    getFloatingShadowStyle,
    getGlassSurfaceStyle,
    getShadowColor,
} from '@lib/theme/contrast'

export { TRANSPARENT_SURFACE_STYLE }

export const useChatBubbleStyle = (isUser = false): ViewStyle => {
    const { color, borderRadius } = Theme.useTheme()
    const [transparentChatUI] = useMMKVBoolean(AppSettings.TransparentChatUI)
    const bubble = isUser ? color.chat.user : color.chat.character
    if (transparentChatUI) {
        return {
            ...TRANSPARENT_SURFACE_STYLE,
            minHeight: 40,
            borderRadius: borderRadius.m,
        }
    }
    return {
        backgroundColor: bubble.background,
        borderColor: bubble.border,
        borderWidth: 1,
        minHeight: 40,
        borderRadius: borderRadius.m,
        shadowColor: getShadowColor(color.shadow),
        boxShadow: [
            {
                offsetX: 1,
                offsetY: 1,
                spreadDistance: 2,
                color: getShadowColor(color.shadow),
                blurRadius: 4,
            },
        ],
    }
}

/** Shared composer bar and input surface styles reflecting TransparentChatInput. */
export const useChatComposerStyles = () => {
    const { color } = Theme.useTheme()
    const [transparentChatInput] = useMMKVBoolean(AppSettings.TransparentChatInput)
    const transparent = transparentChatInput ?? AppSettingsDefault[AppSettings.TransparentChatInput]

    const containerStyle: ViewStyle = transparent
        ? TRANSPARENT_SURFACE_STYLE
        : {
              ...getGlassSurfaceStyle(color),
              ...getFloatingShadowStyle(color),
          }

    return {
        transparent,
        containerStyle,
        inputBackgroundColor: 'transparent',
        iconBackdropColor: 'transparent',
    }
}
