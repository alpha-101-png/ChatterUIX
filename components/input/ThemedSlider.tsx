import Slider from '@react-native-community/slider'
import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'

import { getSurfaceHairlineColor, isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

type ThemedSliderProps = {
    label?: string
    value: number
    onValueChange: (value: number) => void
    onLiveValueChange?: (value: number) => void
    min?: number
    max?: number
    step?: number
    precision?: number
    showInput?: boolean
    disabled?: boolean
}

const clamp = (val: number, min: number, max: number, precision: number) =>
    Math.min(Math.max(parseFloat(val?.toFixed(precision) ?? 0), min), max)

const ThemedSlider: React.FC<ThemedSliderProps> = ({
    label,
    value,
    onValueChange,
    onLiveValueChange,
    min = 0,
    max = 1,
    step = 0,
    precision = 0,
    showInput = true,
    disabled = false,
}) => {
    const styles = useStyles()
    const { color } = Theme.useTheme()
    const light = isLightTheme(color)
    const safeValue = typeof value === 'number' && !Number.isNaN(value) ? value : min
    const [textValue, setTextValue] = useState(safeValue.toString())
    const isFocusedRef = useRef(false)

    const clampSlider = useCallback(
        (val: number) => clamp(val, min, max, precision),
        [min, max, precision]
    )

    useEffect(() => {
        if (!isFocusedRef.current) {
            setTextValue(clampSlider(safeValue).toString())
        }
    }, [safeValue, clampSlider])

    const handleLiveSliderChange = (v: number) => {
        const clamped = clampSlider(v)
        if (!isNaN(clamped)) {
            setTextValue(clamped.toString())
            onLiveValueChange?.(clamped)
        }
    }

    const handleSliderChange = (v: number) => {
        const clamped = clampSlider(v)
        if (!isNaN(clamped)) onValueChange(clamped)
        setTextValue(clamped.toString())
    }

    const handleTextInputChange = (t: string) => {
        setTextValue(t)
        const v = parseFloat(t)
        if (!isNaN(v)) onValueChange(clampSlider(v))
    }

    const handleEndEdit = () => {
        isFocusedRef.current = false
        const v = parseFloat(textValue)
        if (!isNaN(v)) onValueChange(clamp(v, min, max, precision))
        setTextValue(clampSlider(safeValue).toString())
    }

    const baseInk = color.text?._100 ?? color.text?._200 ?? '#ffffff'
    const recessedRailColor = withAlpha(baseInk, light ? 0.14 : 0.16)
    const activeRailColor = disabled ? color.neutral._500 : color.primary._500
    const thumbColor = disabled ? color.neutral._500 : color.primary._500

    return (
        <View style={{ alignItems: 'center' }}>
            {!!label && (
                <Text style={disabled ? styles.itemNameDisabled : styles.itemName}>{label}</Text>
            )}
            <View style={styles.sliderContainer}>
                <View style={styles.sliderWell}>
                    <Slider
                        disabled={disabled}
                        style={styles.slider}
                        step={step}
                        minimumValue={min}
                        maximumValue={max}
                        value={safeValue}
                        onValueChange={handleLiveSliderChange}
                        onSlidingComplete={handleSliderChange}
                        minimumTrackTintColor={activeRailColor}
                        maximumTrackTintColor={recessedRailColor}
                        thumbTintColor={thumbColor}
                    />
                </View>
                {showInput && (
                    <TextInput
                        editable={!disabled}
                        style={[
                            styles.textBox,
                            {
                                minWidth: safeValue > 999999 ? 80 : 64,
                                borderColor: disabled
                                    ? getSurfaceHairlineColor(color)
                                    : withAlpha(color.primary._500, light ? 0.3 : 0.4),
                            },
                        ]}
                        value={textValue}
                        onFocus={() => {
                            isFocusedRef.current = true
                        }}
                        onChangeText={handleTextInputChange}
                        keyboardType="number-pad"
                        submitBehavior="blurAndSubmit"
                        multiline={false}
                        numberOfLines={1}
                        onEndEditing={handleEndEdit}
                        onSubmitEditing={handleEndEdit}
                        onBlur={handleEndEdit}
                    />
                )}
            </View>
        </View>
    )
}

export default ThemedSlider

const useStyles = () => {
    const { color, fontSize, spacing } = Theme.useTheme()
    const light = isLightTheme(color)
    const hairlineColor = getSurfaceHairlineColor(color)
    return StyleSheet.create({
        itemName: {
            color: color.text._100,
        },

        itemNameDisabled: {
            color: color.text._700,
        },

        sliderContainer: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.m,
            width: '100%',
        },

        sliderWell: {
            flex: 1,
            minWidth: 0,
            height: 36,
            borderRadius: 10,
            justifyContent: 'center',
            paddingHorizontal: 4,
            backgroundColor: withAlpha(color.neutral._100, light ? 0.72 : 0.68),
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
        },

        slider: {
            width: '100%',
            height: 34,
        },

        textBox: {
            color: color.text._100,
            backgroundColor: color.neutral._100,
            borderWidth: 1,
            borderRadius: 10,
            paddingHorizontal: spacing.m,
            paddingVertical: 6,
            fontSize: fontSize?.s ?? 12,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            textAlign: 'center',
        },
    })
}
