// Theme fills are opaque #RGB or #RRGGBB colours.
export const getLuminance = (background: string): number => {
    const hex = background.slice(1)
    const expanded = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex
    const channels = [0, 2, 4].map((offset) => {
        const channel = parseInt(expanded.slice(offset, offset + 2), 16) / 255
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
    const hex = shadow.color.slice(1)
    const expanded = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex
    return (
        '#' +
        expanded +
        Math.round(shadow.opacity * 255)
            .toString(16)
            .padStart(2, '0')
    )
}

export const withAlpha = (hexColor: string, alpha: number): string => {
    const clamped = Math.max(0, Math.min(1, alpha))
    if (!hexColor || !hexColor.startsWith('#')) return hexColor
    const raw = hexColor.slice(1)
    const expanded =
        raw.length === 3
            ? [...raw].map((digit) => digit + digit).join('')
            : raw.slice(0, 6)
    if (expanded.length !== 6) return hexColor
    const r = parseInt(expanded.slice(0, 2), 16)
    const g = parseInt(expanded.slice(2, 4), 16)
    const b = parseInt(expanded.slice(4, 6), 16)
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return hexColor
    return `rgba(${r}, ${g}, ${b}, ${clamped})`
}

export const getSurfaceHairlineColor = (color: {
    text?: { _100?: string; _300?: string }
    neutral?: { _100?: string; _300?: string }
    mode?: 'light' | 'dark'
}): string => {
    const baseText = color.text?._100 ?? color.text?._300
    if (!baseText) return color.neutral?._300 ?? 'transparent'
    const isLight = color.mode
        ? color.mode === 'light'
        : color.neutral?._100
          ? getLuminance(color.neutral._100) > 0.5
          : false
    return withAlpha(baseText, isLight ? 0.06 : 0.08)
}

export const getFloatingShadowStyle = (color: {
    shadow?: { color: string; opacity: number }
}) => {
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
        elevation: 6,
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
