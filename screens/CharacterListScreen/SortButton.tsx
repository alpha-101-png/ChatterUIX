import AntDesign from '@react-native-vector-icons/ant-design/static'
import React from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useShallow } from 'zustand/react/shallow'

import { useSpringPress } from '@lib/animations/useSpringPress'
import { useCharacterSortStore } from '@lib/state/characters/sortStore'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const SortButton: React.FC = () => {
    const { t } = useTranslation()
    const { color, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const springPress = useSpringPress()
    const { sortBy, setSortBy, sortDirection, setSortDirection } = useCharacterSortStore(
        useShallow((state) => ({
            sortBy: state.searchType,
            setSortBy: state.setSortBy,
            sortDirection: state.searchOrder,
            setSortDirection: state.setSortDirection,
        }))
    )

    const isAscendingArrow =
        (sortDirection === 'asc' && sortBy === 'modified') ||
        (sortDirection === 'desc' && sortBy === 'name')

    const activeLabel =
        sortBy === 'modified'
            ? t('character.list.sort.recent', 'Recent')
            : t('character.list.columns.name', 'Name')

    const handleToggleSortField = () => {
        triggerSelectionHaptic()
        if (sortBy === 'modified') {
            setSortBy('name')
            setSortDirection('asc')
        } else {
            setSortBy('modified')
            setSortDirection('desc')
        }
    }

    const handleToggleDirection = () => {
        triggerSelectionHaptic()
        setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    }

    return (
        <Animated.View
            style={[
                styles.container,
                {
                    backgroundColor: color.neutral._200,
                    borderColor: hairlineColor,
                },
                springPress.animatedStyle,
            ]}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={activeLabel}
                onPressIn={springPress.onPressIn}
                onPressOut={springPress.onPressOut}
                onPress={handleToggleSortField}
                style={({ pressed }) => [styles.fieldButton, pressed && styles.pressed]}>
                <AntDesign name="swap" size={12} color={color.text._400} />
                <Text style={[styles.label, { color: color.text._200, fontSize: fontSize.s }]}>
                    {activeLabel}
                </Text>
            </Pressable>
            <View style={[styles.divider, { backgroundColor: hairlineColor }]} />
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('character.list.sort.label', 'Sort By')}
                hitSlop={6}
                onPressIn={springPress.onPressIn}
                onPressOut={springPress.onPressOut}
                onPress={handleToggleDirection}
                style={({ pressed }) => [styles.directionButton, pressed && styles.pressed]}>
                <AntDesign
                    name={isAscendingArrow ? 'arrow-up' : 'arrow-down'}
                    size={12}
                    color={color.primary._500}
                />
            </Pressable>
        </Animated.View>
    )
}

export default SortButton

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    fieldButton: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 5,
        paddingLeft: 12,
        paddingRight: 8,
        paddingVertical: 7,
    },
    label: {
        fontWeight: '500',
    },
    divider: {
        width: StyleSheet.hairlineWidth,
        height: 14,
    },
    directionButton: {
        paddingLeft: 8,
        paddingRight: 11,
        paddingVertical: 7,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pressed: {
        opacity: 0.7,
    },
})
