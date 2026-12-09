import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import Avatar from '@components/views/Avatar'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { Characters } from '@lib/state/characters'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const UserInfo = () => {
    const { t } = useTranslation()
    const router = useRouter()
    const { color, fontSize, borderRadius } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const springPress = useSpringPress()
    const { userName, imageId } = Characters.useUserStore(
        useShallow((state) => ({
            userName: state.card?.name,
            imageId: state.card?.image_id ?? 0,
        }))
    )

    return (
        <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={t('users.switchPersona', 'Switch Persona')}
            onPressIn={springPress.onPressIn}
            onPressOut={springPress.onPressOut}
            onPress={() => {
                triggerSelectionHaptic()
                router.push('/users')
            }}
            style={[
                styles.card,
                {
                    backgroundColor: color.neutral._200,
                    borderColor: hairlineColor,
                    borderRadius: borderRadius.l,
                },
                springPress.animatedStyle,
            ]}>
            <Avatar
                targetImage={Characters.getCardImageUri(imageId)}
                style={[
                    styles.avatar,
                    {
                        backgroundColor: color.neutral._300,
                        borderColor: hairlineColor,
                    },
                ]}
            />
            <View style={styles.textColumn}>
                <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={[styles.name, { fontSize: fontSize.l, color: color.text._100 }]}>
                    {userName}
                </Text>
                <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={[styles.hint, { fontSize: fontSize.s, color: color.text._400 }]}>
                    {t('users.switchPersona', 'Switch Persona')}
                </Text>
            </View>
            <AntDesign name="right" size={13} color={color.text._400} />
        </AnimatedPressable>
    )
}

export default UserInfo

const styles = StyleSheet.create({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginHorizontal: 12,
        marginTop: 12,
        marginBottom: 10,
        borderWidth: StyleSheet.hairlineWidth,
    },
    avatar: {
        width: 44,
        height: 44,
        borderRadius: 12,
        borderWidth: StyleSheet.hairlineWidth,
    },
    textColumn: {
        flex: 1,
        rowGap: 2,
    },
    name: {
        fontWeight: '600',
    },
    hint: {
        fontWeight: '400',
    },
})
