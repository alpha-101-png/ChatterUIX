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
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { cleanLocalModelFilename, getRemoteConnectionParts } from '@lib/utils/connectionDisplay'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

export const STATUS_DOT_ACTIVE = '#34D399'
export const STATUS_DOT_INACTIVE = '#FBBF24'

const ActiveConnectionPill = () => {
    const { t } = useTranslation()
    const router = useRouter()
    const { color, fontSize, borderRadius } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const appMode = useAppModeStore((state) => state.appMode)
    const { activeConnection, activeTemplate } = useActiveConnection()
    const loadedModel = Llama.useLlamaModelStore((state) => state.model)
    const lastModel = Llama.useLlamaPreferencesStore(useShallow((state) => state.lastModel))
    const springPress = useSpringPress()

    const isRemote = appMode === 'remote'
    const remoteParts = getRemoteConnectionParts(activeConnection, activeTemplate)
    const localLabel = cleanLocalModelFilename(loadedModel ?? lastModel)

    const isConfigured = isRemote
        ? !!(remoteParts.providerLabel || remoteParts.modelLabel)
        : !!localLabel

    const line1Text = isRemote
        ? (remoteParts.providerLabel ?? t('appMode.connectionPill.remoteConnection', 'Remote API'))
        : t('appMode.connectionPill.localModel', 'Local Model')

    const line2Text = isRemote
        ? (remoteParts.modelLabel ??
          (isConfigured
              ? (remoteParts.providerLabel ??
                t('appMode.connectionPill.noModelSelected', 'No Model Selected'))
              : t('appMode.connectionPill.noRemoteConnection', 'No Remote Connection')))
        : (localLabel ?? t('appMode.connectionPill.noLocalModel', 'No Local Model Selected'))

    return (
        <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`${line1Text}: ${line2Text}`}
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
                    borderColor: hairlineColor,
                    borderRadius: borderRadius.l,
                },
                springPress.animatedStyle,
            ]}>
            <View style={styles.textColumn}>
                <View style={styles.providerRow}>
                    <View
                        style={[
                            styles.dot,
                            {
                                backgroundColor: isConfigured
                                    ? STATUS_DOT_ACTIVE
                                    : STATUS_DOT_INACTIVE,
                            },
                        ]}
                    />
                    <Text
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[
                            styles.providerLabel,
                            {
                                color: color.text._400,
                                fontSize: fontSize.s,
                            },
                        ]}>
                        {line1Text}
                    </Text>
                </View>
                <Text
                    numberOfLines={2}
                    ellipsizeMode="tail"
                    style={[
                        styles.modelLabel,
                        {
                            color: isConfigured ? color.text._100 : color.text._400,
                            fontSize: fontSize.m,
                        },
                    ]}>
                    {line2Text}
                </Text>
            </View>
            <AntDesign name="right" size={12} color={color.text._400} />
        </AnimatedPressable>
    )
}

export default ActiveConnectionPill

const styles = StyleSheet.create({
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 10,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginHorizontal: 12,
        marginBottom: 10,
    },
    textColumn: {
        flex: 1,
        rowGap: 3,
    },
    providerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 6,
    },
    dot: {
        width: 7,
        height: 7,
        borderRadius: 999,
    },
    providerLabel: {
        flex: 1,
        fontWeight: '500',
    },
    modelLabel: {
        fontWeight: '600',
        lineHeight: 19,
    },
})
