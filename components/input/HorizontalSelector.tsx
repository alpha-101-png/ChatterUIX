import MaterialIcons, {
    MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static'
import { useCallback, useEffect, useRef } from 'react'
import {
    Pressable,
    StyleSheet,
    Text,
    type StyleProp,
    type TextStyle,
    View,
    type ViewStyle,
} from 'react-native'
import Animated, {
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated'

import ThemedIcon, { type IconName } from '@components/icons/ThemedIcon'
import { getSurfaceHairlineColor, isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

type HorizontalSelectorProps<T> = {
    values: {
        label: string
        value: T
        icon?: MaterialIconsIconName | Exclude<IconName, string>
        iconSize?: number
    }[]
    selected: T
    onPress: (selected: T) => void
    label?: string
    description?: string
    disabled?: boolean
    itemStyle?: StyleProp<ViewStyle>
    labelStyle?: StyleProp<TextStyle>
    viewStyle?: StyleProp<ViewStyle>
    selectorStyle?: StyleProp<ViewStyle>
}

const HorizontalSelector = <T,>({
    values,
    selected,
    onPress,
    label,
    description,
    disabled = false,
    viewStyle,
    selectorStyle,
    itemStyle,
    labelStyle,
}: HorizontalSelectorProps<T>) => {
    const { color, spacing, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const light = isLightTheme(color)
    const shadow = color.shadow ?? { color: '#000000', opacity: 0.3 }
    const thumbHighlight = light ? color.neutral._200 : color.text._100
    const viewRef = useRef<View>(null)
    const initialRender = useRef(true)
    const animatedValues = useSharedValue({
        top: 0,
        left: 0,
        width: 0,
        height: 0,
    })
    const animatedStyle = useAnimatedStyle(() => {
        return animatedValues.value
    })

    const updateSelection = useCallback(() => {
        if (!viewRef.current) return
        viewRef.current.measure((x, y, width, height) => {
            animatedValues.value = withTiming(
                {
                    top: y,
                    left: x,
                    width: width,
                    height: height,
                },
                { duration: initialRender.current ? 0 : 240, easing: Easing.out(Easing.ease) }
            )
            initialRender.current = false
        })
    }, [animatedValues])

    useEffect(updateSelection, [updateSelection, selected])

    return (
        <View style={[{ rowGap: spacing.s }, viewStyle]}>
            {!!label && (
                <Text
                    style={{
                        color: color.text._100,
                    }}>
                    {label}
                </Text>
            )}

            <View
                onLayout={updateSelection}
                style={[
                    {
                        flexDirection: 'row',
                        justifyContent: 'space-evenly',
                        borderColor: hairlineColor,
                        backgroundColor: color.neutral._200,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderRadius: 10,
                        padding: 3,
                    },
                    selectorStyle,
                ]}>
                <Animated.View
                    pointerEvents="none"
                    style={[
                        {
                            position: 'absolute',
                            backgroundColor: color.primary._300,
                            borderRadius: 8,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: withAlpha(color.text._100, light ? 0.1 : 0.14),
                            borderTopWidth: 1,
                            borderTopColor: withAlpha(thumbHighlight, light ? 0.65 : 0.24),
                            shadowColor: shadow.color,
                            shadowOffset: { width: 0, height: 1 },
                            shadowOpacity: Math.min(shadow.opacity * 0.22, 0.2),
                            shadowRadius: 3,
                            elevation: 2,
                        },
                        animatedStyle,
                    ]}
                />

                {values.map((item, index) => {
                    const isSelected = item.value === selected
                    const itemColor = color.text[isSelected ? '_100' : '_400']
                    return (
                        <Pressable
                            ref={isSelected ? viewRef : null}
                            onLayout={isSelected ? updateSelection : undefined}
                            key={index}
                            disabled={disabled}
                            onPress={() => {
                                if (!disabled) {
                                    if (item.value !== selected) {
                                        triggerSelectionHaptic()
                                    }
                                    onPress(item.value)
                                }
                            }}
                            style={[
                                {
                                    flex: 1,
                                    paddingVertical: spacing.m,
                                    alignItems: 'center',
                                    flexDirection: 'row',
                                    justifyContent: 'center',
                                    columnGap: 8,
                                },
                                itemStyle,
                            ]}>
                            {item.icon &&
                                (typeof item.icon === 'object' ? (
                                    <ThemedIcon
                                        iconName={item.icon}
                                        size={item.iconSize ?? 16}
                                        color={itemColor}
                                    />
                                ) : (
                                    <MaterialIcons
                                        name={item.icon}
                                        size={item.iconSize ?? 16}
                                        color={itemColor}
                                    />
                                ))}
                            <Text
                                style={[
                                    {
                                        color: itemColor,
                                        fontSize: fontSize.s,
                                        fontWeight: isSelected ? '600' : '500',
                                    },
                                    labelStyle,
                                ]}>
                                {item.label}
                            </Text>
                        </Pressable>
                    )
                })}
            </View>

            {!!description && (
                <Text
                    style={{
                        color: color.text._400,
                    }}>
                    {description}
                </Text>
            )}
        </View>
    )
}

export default HorizontalSelector
