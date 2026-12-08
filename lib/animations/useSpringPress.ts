import { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'

export const SPRING_PRESS_CONFIG = {
    damping: 18,
    stiffness: 320,
    mass: 0.6,
} as const

/**
 * Provides smooth spring scale press-in (`0.97`) and press-out (`1`) feedback.
 */
export const useSpringPress = (disabled: boolean | null = false, pressedScale = 0.97) => {
    const scale = useSharedValue(1)

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }))

    const onPressIn = () => {
        if (disabled) return
        scale.set(withSpring(pressedScale, SPRING_PRESS_CONFIG))
    }

    const onPressOut = () => {
        scale.set(withSpring(1, SPRING_PRESS_CONFIG))
    }

    return {
        animatedStyle,
        onPressIn,
        onPressOut,
    }
}
