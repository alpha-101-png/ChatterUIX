import { type PressableProps, type StyleProp, type ViewStyle } from 'react-native'

import { type ListCardAppearance, useListCardStyle } from '@components/views/ListCard'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

export type ListButtonProps = Omit<PressableProps, 'style'> &
    ListCardAppearance & {
        style?: StyleProp<ViewStyle>
    }

const ListButton = ({
    active,
    warning,
    disabled = false,
    style,
    accessibilityState,
    onPressIn,
    onPressOut,
    ...props
}: ListButtonProps) => {
    const cardStyle = useListCardStyle({ active, warning })
    const { color } = Theme.useTheme()
    const springPress = useSpringPress(disabled)
    return (
        <AnimatedPressable
            accessibilityRole="button"
            {...props}
            disabled={disabled}
            accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
            onPressIn={(event) => {
                springPress.onPressIn()
                onPressIn?.(event)
            }}
            onPressOut={(event) => {
                springPress.onPressOut()
                onPressOut?.(event)
            }}
            style={[
                cardStyle,
                disabled && { borderColor: getSurfaceHairlineColor(color), opacity: 0.5 },
                style,
                springPress.animatedStyle,
            ]}
        />
    )
}

export default ListButton
