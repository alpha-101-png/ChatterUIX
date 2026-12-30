import { StyleSheet, type ViewStyle } from 'react-native'

type ThemeSurfaceColor = {
    text?: { _100?: string; _300?: string }
    neutral?: { _100?: string; _200?: string; _300?: string }
    shadow?: { color: string; opacity: number }
    mode?: 'light' | 'dark'
}

/** Shared green dot color used for active connection and active lorebook indicators. */
export const STATUS_DOT_ACTIVE = '#34D399'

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

const NAMED_RGB_COLORS: Record<string, readonly [number, number, number]> = {
    black: [0, 0, 0],
    white: [255, 255, 255],
}

export const parseColorChannels = (color?: string): [number, number, number] | null => {
    if (!color) return null
    const trimmed = color.trim()
    if (!trimmed || trimmed.toLowerCase() === 'transparent') return null

    const named = NAMED_RGB_COLORS[trimmed.toLowerCase()]
    if (named) return [named[0], named[1], named[2]]

    if (trimmed.startsWith('#')) {
        const hex = trimmed.slice(1)
        if (/^[0-9a-fA-F]{3,4}$/.test(hex)) {
            return [
                parseInt(hex[0] + hex[0], 16),
                parseInt(hex[1] + hex[1], 16),
                parseInt(hex[2] + hex[2], 16),
            ]
        }
        if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) {
            return [
                parseInt(hex.slice(0, 2), 16),
                parseInt(hex.slice(2, 4), 16),
                parseInt(hex.slice(4, 6), 16),
            ]
        }
        return null
    }

    const rgbMatch = trimmed.match(
        /^rgba?\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)(?:\s*,\s*[+-]?\d*\.?\d+\s*)?\)$/i
    )
    if (rgbMatch) {
        const clampByte = (value: string) => Math.max(0, Math.min(255, Math.round(Number(value))))
        const r = clampByte(rgbMatch[1])
        const g = clampByte(rgbMatch[2])
        const b = clampByte(rgbMatch[3])
        if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
        return [r, g, b]
    }

    return null
}

const isColorDistinct = (first: string, second?: string): boolean => {
    const rgbA = parseColorChannels(first)
    const rgbB = parseColorChannels(second)
    if (!rgbA) return false
    if (!rgbB) return true
    return (
        Math.max(
            Math.abs(rgbA[0] - rgbB[0]),
            Math.abs(rgbA[1] - rgbB[1]),
            Math.abs(rgbA[2] - rgbB[2])
        ) >= 6
    )
}

const firstParseableColor = (...candidates: (string | undefined)[]): string | undefined =>
    candidates.find((candidate) => parseColorChannels(candidate) !== null)

export const getLuminance = (background: string): number => {
    const rgb = parseColorChannels(background)
    if (!rgb) return 0
    const channels = rgb.map((value) => {
        const channel = value / 255
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

export const getContrastRatio = (foreground: string, background: string): number => {
    const first = getLuminance(foreground)
    const second = getLuminance(background)
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

export const getContrastingColor = (background: string): '#000000' | '#ffffff' => {
    const luminance = getLuminance(background)
    const blackContrast = (luminance + 0.05) / 0.05
    const whiteContrast = 1.05 / (luminance + 0.05)
    return blackContrast >= whiteContrast ? '#000000' : '#ffffff'
}

export const getShadowColor = (shadow: { color: string; opacity: number }): string => {
    const rgb = parseColorChannels(shadow.color)
    const alpha = Math.max(0, Math.min(1, shadow.opacity))
    if (!rgb) return `rgba(0, 0, 0, ${alpha})`
    return (
        '#' +
        rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('') +
        Math.round(alpha * 255)
            .toString(16)
            .padStart(2, '0')
    )
}

export const withAlpha = (colorValue: string, alpha: number): string => {
    const clamped = Math.max(0, Math.min(1, alpha))
    const rgb = parseColorChannels(colorValue)
    if (!rgb) return colorValue
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamped})`
}

export const isLightTheme = (color: ThemeSurfaceColor): boolean =>
    color.mode
        ? color.mode === 'light'
        : color.neutral?._100
          ? getLuminance(color.neutral._100) > 0.5
          : false

export const getSurfaceHairlineColor = (color: ThemeSurfaceColor): string => {
    const baseText = color.text?._100 ?? color.text?._300
    if (!baseText) return color.neutral?._300 ?? 'transparent'
    return withAlpha(baseText, isLightTheme(color) ? 0.06 : 0.08)
}

/** Subtle 1px top-edge catchlight for elevated cards. */
export const getCardCatchlightStyle = (color: ThemeSurfaceColor): ViewStyle => {
    const hairlineColor = getSurfaceHairlineColor(color)
    const baseText = color.text?._100 ?? color.text?._300
    const light = isLightTheme(color)
    return {
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: hairlineColor,
        borderTopWidth: 1,
        borderTopColor: baseText ? withAlpha(baseText, light ? 0.08 : 0.07) : hairlineColor,
    }
}

const resolveGlassFill = (
    color: ThemeSurfaceColor,
    light: boolean,
    explicitFill?: string
): string => {
    if (explicitFill && parseColorChannels(explicitFill)) return explicitFill

    const bg = firstParseableColor(color.neutral?._100)
    const primary = firstParseableColor(color.neutral?._200)
    if (primary && (!bg || isColorDistinct(primary, bg))) return primary

    const stepped = firstParseableColor(color.neutral?._300)
    if (stepped && (!bg || isColorDistinct(stepped, bg))) return stepped

    if (bg) {
        const rgb = parseColorChannels(bg)!
        if (!light) {
            const lift = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.14))
            return `rgb(${lift(rgb[0])}, ${lift(rgb[1])}, ${lift(rgb[2])})`
        }
        return primary ?? bg
    }

    return light ? '#ffffff' : '#26222E'
}

export const getGlassSurfaceTokens = (
    color: ThemeSurfaceColor,
    options?: { alpha?: number; fillColor?: string }
) => {
    const light = isLightTheme(color)
    const baseSurface = resolveGlassFill(color, light, options?.fillColor)
    const baseInk = firstParseableColor(color.text?._100, color.text?._300)
    const borderInk = baseInk ?? (light ? '#000000' : '#ffffff')
    const alpha = options?.alpha ?? 0.8
    const backgroundColor = withAlpha(baseSurface, alpha)
    const borderColor = withAlpha(borderInk, light ? (baseInk ? 0.1 : 0.12) : baseInk ? 0.14 : 0.16)
    const borderTopColor = withAlpha(
        borderInk,
        light ? (baseInk ? 0.16 : 0.18) : baseInk ? 0.22 : 0.24
    )
    const sheenColor = light
        ? (firstParseableColor(color.neutral?._200, color.neutral?._100) ?? '#ffffff')
        : (baseInk ?? '#ffffff')
    const sheenColors: [string, string] = [
        withAlpha(sheenColor, light ? 0.35 : 0.1),
        withAlpha(sheenColor, 0),
    ]

    return {
        isLight: light,
        backgroundColor,
        borderColor,
        borderTopColor,
        sheenColors,
    }
}

/** Pure-RN Spatial + Light Glass surface style for floating controls (never cards or lists). */
export const getGlassSurfaceStyle = (
    color: ThemeSurfaceColor,
    options?: { alpha?: number; fillColor?: string }
): ViewStyle => {
    const tokens = getGlassSurfaceTokens(color, options)
    return {
        backgroundColor: tokens.backgroundColor,
        borderWidth: 1,
        borderColor: tokens.borderColor,
        borderTopColor: tokens.borderTopColor,
        overflow: 'hidden',
    }
}

export const getFloatingShadowStyle = (color: { shadow?: { color: string; opacity: number } }) => {
    const shadow = color.shadow ?? { color: '#000000', opacity: 0.35 }
    const boxShadowColor = getShadowColor({
        color: shadow.color,
        opacity: Math.min(shadow.opacity, 0.25),
    })
    return {
        shadowColor: shadow.color,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: Math.min(shadow.opacity * 0.25, 0.22),
        shadowRadius: 12,
        boxShadow: [
            {
                offsetX: 0,
                offsetY: 6,
                blurRadius: 16,
                spreadDistance: 0,
                color: boxShadowColor,
            },
        ],
    }
}
