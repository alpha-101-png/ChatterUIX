import type { ViewStyle } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'

import { AppSettings } from '@lib/constants/appSettings'
import { Theme } from '@lib/theme/ThemeManager'
import { getShadowColor } from '@lib/theme/contrast'

/** Shared transparent surface overrides that strip card fill, border, and shadows. */
export const TRANSPARENT_SURFACE_STYLE: ViewStyle = {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    shadowColor: 'transparent',
    boxShadow: [],
}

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

/** Shared composer bar and input surface styles reflecting TransparentChatUI. */
export const useChatComposerStyles = () => {
    const { color } = Theme.useTheme()
    const [transparentChatUI] = useMMKVBoolean(AppSettings.TransparentChatUI)
    const transparent = !!transparentChatUI

    const containerStyle: ViewStyle = transparent
        ? TRANSPARENT_SURFACE_STYLE
        : {
              backgroundColor: color.neutral._100 + 'cc',
              borderWidth: 1,
              borderColor: color.neutral._200,
              boxShadow: [
                  {
                      offsetX: 1,
                      offsetY: 1,
                      color: getShadowColor(color.shadow),
                      spreadDistance: 1,
                      blurRadius: 4,
                  },
              ],
          }

    return {
        transparent,
        containerStyle,
        inputBackgroundColor: transparent ? 'transparent' : color.neutral._100,
        iconBackdropColor: transparent ? 'transparent' : color.neutral._200,
    }
}
