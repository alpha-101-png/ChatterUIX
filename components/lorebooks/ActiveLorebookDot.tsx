import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { isLightTheme, STATUS_DOT_ACTIVE, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

type ActiveLorebookDotProps = {
    size?: number
    accessibilityLabel?: string
    style?: StyleProp<ViewStyle>
}

/**
 * Small green status dot with a subtle soft halo ring for active lorebooks,
 * designed to stay legible on both dark and light theme surfaces.
 */
const ActiveLorebookDot: React.FC<ActiveLorebookDotProps> = ({
    size = 8,
    accessibilityLabel,
    style,
}) => {
    const { color } = Theme.useTheme()
    const light = isLightTheme(color)
    const haloSize = size + 6

    return (
        <View
            accessible={Boolean(accessibilityLabel)}
            accessibilityLabel={accessibilityLabel}
            accessibilityRole={accessibilityLabel ? 'image' : undefined}
            style={[
                styles.halo,
                {
                    width: haloSize,
                    height: haloSize,
                    borderRadius: haloSize / 2,
                    backgroundColor: withAlpha(STATUS_DOT_ACTIVE, light ? 0.24 : 0.18),
                    borderColor: withAlpha(STATUS_DOT_ACTIVE, light ? 0.42 : 0.3),
                },
                style,
            ]}>
            <View
                style={{
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    backgroundColor: STATUS_DOT_ACTIVE,
                }}
            />
        </View>
    )
}

export default ActiveLorebookDot

const styles = StyleSheet.create({
    halo: {
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: StyleSheet.hairlineWidth,
        flexShrink: 0,
    },
})
