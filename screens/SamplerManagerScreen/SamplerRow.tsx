import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Switch, Text, View } from 'react-native'

import { getCardCatchlightStyle } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerLightImpactHaptic } from '@lib/utils/haptics'

type SamplerRowProps = {
    samplerID: string
    label: string
    description?: string
    enabled: boolean
    onToggleEnabled: (enabled: boolean) => void
    headerContent?: ReactNode
    children?: ReactNode
}

const SamplerRow = ({
    samplerID,
    label,
    description,
    enabled,
    onToggleEnabled,
    headerContent,
    children,
}: SamplerRowProps) => {
    const { t } = useTranslation()
    const { color } = Theme.useTheme()
    const styles = useStyles()

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                {headerContent ? (
                    <View
                        testID={`sampler-control-${samplerID}`}
                        style={[styles.headerContent, !enabled && styles.disabledControl]}
                        pointerEvents={enabled ? 'auto' : 'none'}>
                        {headerContent}
                    </View>
                ) : (
                    <View style={styles.headerText}>
                        <Text style={[styles.label, !enabled && styles.labelDisabled]}>
                            {label}
                        </Text>
                        {!!description && (
                            <Text style={[styles.description, !enabled && styles.labelDisabled]}>
                                {description}
                            </Text>
                        )}
                    </View>
                )}
                <Switch
                    accessibilityRole="switch"
                    accessibilityLabel={t('sampler.toggle.accessibilityLabel', { name: label })}
                    accessibilityState={{ checked: enabled }}
                    accessibilityHint={
                        enabled ? t('sampler.toggle.enabled') : t('sampler.toggle.disabled')
                    }
                    testID={`sampler-toggle-${samplerID}`}
                    value={enabled}
                    onValueChange={(nextValue) => {
                        triggerLightImpactHaptic()
                        onToggleEnabled(nextValue)
                    }}
                    trackColor={{ false: color.neutral._300, true: color.primary._300 }}
                    thumbColor={enabled ? color.primary._500 : color.neutral._400}
                    ios_backgroundColor={color.neutral._300}
                    style={styles.compactSwitch}
                />
            </View>
            {!!headerContent && !!description && (
                <Text style={[styles.description, !enabled && styles.labelDisabled]}>
                    {description}
                </Text>
            )}
            {children !== undefined && children !== null && (
                <View
                    testID={`sampler-control-${samplerID}`}
                    style={!enabled ? styles.disabledControl : undefined}
                    pointerEvents={enabled ? 'auto' : 'none'}>
                    {children}
                </View>
            )}
        </View>
    )
}

export default SamplerRow

const useStyles = () => {
    const { color, fontSize, spacing } = Theme.useTheme()
    const catchlight = getCardCatchlightStyle(color)
    const cardBackground = color.neutral._200 ?? color.neutral._300
    return StyleSheet.create({
        container: {
            rowGap: spacing.m,
            backgroundColor: cardBackground,
            borderRadius: 14,
            padding: spacing.l,
            ...catchlight,
        },

        header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: spacing.m,
        },

        headerContent: {
            flex: 1,
        },

        headerText: {
            flex: 1,
            rowGap: 2,
        },

        label: {
            color: color.text._100,
            fontSize: fontSize.m,
            fontWeight: '600',
        },

        labelDisabled: {
            color: color.text._500,
        },

        description: {
            color: color.text._400,
            fontSize: fontSize.s,
            lineHeight: 17,
        },

        compactSwitch: {
            transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }],
        },

        disabledControl: {
            opacity: 0.45,
        },
    })
}
