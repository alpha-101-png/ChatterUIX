import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { Llama } from '@lib/engine/Local/LlamaLocal'
import { useActiveConnection } from '@lib/hooks/ActiveConnection'
import { useAppModeStore } from '@lib/state/AppMode'
import { Theme } from '@lib/theme/ThemeManager'
import { cleanLocalModelFilename, getRemoteConnectionLabel } from '@lib/utils/connectionDisplay'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

export const STATUS_DOT_ACTIVE = '#34D399'
export const STATUS_DOT_INACTIVE = '#FBBF24'

const ActiveConnectionPill = () => {
    const { t } = useTranslation()
    const router = useRouter()
    const { color, fontSize } = Theme.useTheme()
    const appMode = useAppModeStore((state) => state.appMode)
    const { activeConnection, activeTemplate } = useActiveConnection()
    const loadedModel = Llama.useLlamaModelStore((state) => state.model)
    const lastModel = Llama.useLlamaPreferencesStore(useShallow((state) => state.lastModel))
    const springPress = useSpringPress()

    const isRemote = appMode === 'remote'
    const remoteLabel = getRemoteConnectionLabel(activeConnection, activeTemplate)
    const localLabel = cleanLocalModelFilename(loadedModel ?? lastModel)

    const isConfigured = isRemote ? !!remoteLabel : !!localLabel
    const displayLabel = isRemote
        ? (remoteLabel ?? t('appMode.connectionPill.noRemoteConnection', 'No Remote Connection'))
        : (localLabel ?? t('appMode.connectionPill.noLocalModel', 'No Local Model Selected'))

    return (
        <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={displayLabel}
            onPressIn={springPress.onPressIn}
            onPressOut={springPress.onPressOut}
            onPress={() => {
                triggerSelectionHaptic()
                router.push(isRemote ? '/connections' : '/models')
            }}
            style={[
                styles.pill,
                {
                    backgroundColor: color.neutral._200,
                    borderColor: color.neutral._300,
                },
                springPress.animatedStyle,
            ]}>
            <View
                style={[
                    styles.dot,
                    { backgroundColor: isConfigured ? STATUS_DOT_ACTIVE : STATUS_DOT_INACTIVE },
                ]}
            />
            <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                    styles.label,
                    {
                        color: isConfigured ? color.text._200 : color.text._400,
                        fontSize: fontSize.s,
                    },
                ]}>
                {displayLabel}
            </Text>
            <AntDesign name="right" size={11} color={color.text._400} />
        </AnimatedPressable>
    )
}

export default ActiveConnectionPill

const styles = StyleSheet.create({
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 8,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginHorizontal: 12,
        marginBottom: 10,
    },
    dot: {
        width: 8,
        height: 8,
        borderRadius: 999,
    },
    label: {
        flex: 1,
        fontWeight: '500',
    },
})
