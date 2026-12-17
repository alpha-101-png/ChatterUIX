import AntDesign, { type AntDesignIconName } from '@react-native-vector-icons/ant-design/static'
import { type Href, useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import ListButton from '@components/buttons/ListButton'
import TText from '@components/text/TText'
import { ListCardSection } from '@components/views/ListCard'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const SettingsLink = ({
    href,
    icon,
    title,
    description,
    onPress,
    grouped = false,
}: {
    href?: Href
    onPress?: () => void
    icon: AntDesignIconName
    title: string
    description?: string
    grouped?: boolean
}) => {
    const router = useRouter()
    const { color } = Theme.useTheme()
    const springPress = useSpringPress()
    const iconBoxBackground = withAlpha(color.primary._500, 0.14)
    const iconColor = isLightTheme(color)
        ? color.primary._500
        : (color.primary._700 ?? color.primary._500)

    const handlePress = () => {
        triggerSelectionHaptic()
        if (onPress) {
            onPress()
        } else if (href) {
            router.push(href)
        }
    }

    const rowContent = (
        <>
            <ListCardSection style={styles.leftSection}>
                <View style={[styles.iconBox, { backgroundColor: iconBoxBackground }]}>
                    <AntDesign name={icon} size={18} color={iconColor} />
                </View>
                <View style={styles.textColumn}>
                    <TText size={16}>{title}</TText>
                    {description && (
                        <TText color="400" size={12}>
                            {description}
                        </TText>
                    )}
                </View>
            </ListCardSection>
            <ListCardSection style={styles.rightSection}>
                <AntDesign name="right" size={14} color={color.text._400} />
            </ListCardSection>
        </>
    )

    if (grouped) {
        return (
            <AnimatedPressable
                accessibilityRole="button"
                onPressIn={springPress.onPressIn}
                onPressOut={springPress.onPressOut}
                onPress={handlePress}
                style={[styles.groupedRow, springPress.animatedStyle]}>
                {rowContent}
            </AnimatedPressable>
        )
    }

    return (
        <ListButton active={false} onPress={handlePress} style={styles.card}>
            {rowContent}
        </ListButton>
    )
}

export default SettingsLink

const styles = StyleSheet.create({
    card: {
        width: '100%',
        alignSelf: 'stretch',
        marginHorizontal: 0,
        paddingHorizontal: 14,
        paddingVertical: 14,
        columnGap: 12,
        alignItems: 'center',
    },
    groupedRow: {
        width: '100%',
        alignSelf: 'stretch',
        marginHorizontal: 0,
        paddingHorizontal: 14,
        paddingVertical: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: 12,
    },
    leftSection: {
        columnGap: 14,
        flex: 1,
        alignItems: 'center',
    },
    iconBox: {
        width: 36,
        height: 36,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    textColumn: {
        flex: 1,
        rowGap: 4,
    },
    rightSection: {
        alignItems: 'center',
        justifyContent: 'center',
    },
})
