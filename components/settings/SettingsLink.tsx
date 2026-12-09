import AntDesign, { type AntDesignIconName } from '@react-native-vector-icons/ant-design/static'
import { type Href, useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import ListButton from '@components/buttons/ListButton'
import TText from '@components/text/TText'
import { ListCardSection } from '@components/views/ListCard'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const SettingsLink = ({
    href,
    icon,
    title,
    description,
    onPress,
}: {
    href?: Href
    onPress?: () => void
    icon: AntDesignIconName
    title: string
    description?: string
}) => {
    const router = useRouter()
    const { color } = Theme.useTheme()
    return (
        <ListButton
            active={false}
            onPress={() => {
                triggerSelectionHaptic()
                if (onPress) {
                    onPress()
                } else if (href) {
                    router.push(href)
                }
            }}
            style={styles.card}>
            <ListCardSection style={styles.leftSection}>
                <View style={[styles.iconBox, { backgroundColor: color.neutral._300 }]}>
                    <AntDesign name={icon} size={19} color={color.text._100} />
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
    leftSection: {
        columnGap: 14,
        flex: 1,
        alignItems: 'center',
    },
    iconBox: {
        width: 38,
        height: 38,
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
