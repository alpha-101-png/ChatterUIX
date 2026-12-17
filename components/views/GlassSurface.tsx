import { LinearGradient } from 'expo-linear-gradient'
import type { ReactNode } from 'react'
import { type StyleProp, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native'

import {
    TRANSPARENT_SURFACE_STYLE,
    getFloatingShadowStyle,
    getGlassSurfaceTokens,
    isLightTheme,
    parseColorChannels,
    withAlpha,
} from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

type GlassSurfaceProps = ViewProps & {
    children?: ReactNode
    borderRadius?: number
    alpha?: number
    fillColor?: string
    transparent?: boolean
    containerStyle?: StyleProp<ViewStyle>
    style?: StyleProp<ViewStyle>
}

/**
 * Pure React Native Spatial + Light Glass wrapper for floating controls.
 * Separates outer floating shadow from the inner clipped translucent shell so
 * rounded shells retain crisp 1px top-lit specular borders without clipping shadows.
 */
export const GlassSurface = ({
    children,
    borderRadius = 999,
    alpha = 0.8,
    fillColor,
    transparent = false,
    containerStyle,
    style,
    ...rest
}: GlassSurfaceProps) => {
    const { color } = Theme.useTheme()
    const shadowStyle = getFloatingShadowStyle(color)
    const tokens = getGlassSurfaceTokens(color, { alpha, fillColor })

    return (
        <View style={[!transparent && shadowStyle, { borderRadius }, containerStyle]}>
            <View
                {...rest}
                style={[
                    { borderRadius, overflow: 'hidden', alignSelf: 'stretch', minWidth: 0 },
                    transparent
                        ? TRANSPARENT_SURFACE_STYLE
                        : {
                              backgroundColor: tokens.backgroundColor,
                              borderWidth: 1,
                              borderColor: tokens.borderColor,
                              borderTopColor: tokens.borderTopColor,
                          },
                    style,
                ]}>
                {!transparent && (
                    <LinearGradient
                        pointerEvents="none"
                        colors={tokens.sheenColors}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0, y: 1 }}
                        style={styles.topSheen}
                    />
                )}
                {children}
            </View>
        </View>
    )
}

type FloatingBottomGradientProps = {
    height?: number
    visible?: boolean
    style?: StyleProp<ViewStyle>
}

/**
 * Soft vertical edge-feathering backdrop behind floating bottom bars so scrolling
 * content fades cleanly underneath without blocking taps or scrolling.
 */
export const FloatingBottomGradient = ({
    height = 108,
    visible = true,
    style,
}: FloatingBottomGradientProps) => {
    const { color } = Theme.useTheme()
    if (!visible) return null

    const fallbackBase = isLightTheme(color) ? '#ffffff' : '#121018'
    const gradientBase = parseColorChannels(color.neutral?._100) ? color.neutral._100 : fallbackBase
    const topClear = withAlpha(gradientBase, 0)
    const midTint = withAlpha(gradientBase, 0.34)
    const bottomSolid = withAlpha(gradientBase, 0.62)

    return (
        <View pointerEvents="none" style={[styles.bottomGradientContainer, { height }, style]}>
            <LinearGradient
                colors={[topClear, midTint, bottomSolid]}
                locations={[0, 0.55, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={StyleSheet.absoluteFill}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    topSheen: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 14,
    },
    bottomGradientContainer: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 40,
    },
})
