import { Children, Fragment, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import TText from '@components/text/TText'
import { getCardCatchlightStyle, getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

type SettingsGroupProps = {
    title: string
    children: ReactNode
}

const SettingsGroup = ({ title, children }: SettingsGroupProps) => {
    const { color } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const catchlightStyle = getCardCatchlightStyle(color)
    const rows = Children.toArray(children).filter(Boolean)

    return (
        <View style={styles.section}>
            <TText color="400" size={11} style={styles.sectionHeader}>
                {title}
            </TText>
            <View
                style={[
                    styles.card,
                    { backgroundColor: color.neutral._200 },
                    catchlightStyle,
                ]}>
                {rows.map((child, index) => (
                    <Fragment key={index}>
                        {index > 0 && (
                            <View style={[styles.divider, { backgroundColor: hairlineColor }]} />
                        )}
                        {child}
                    </Fragment>
                ))}
            </View>
        </View>
    )
}

export default SettingsGroup

const styles = StyleSheet.create({
    section: {
        width: '100%',
        marginBottom: 8,
    },
    sectionHeader: {
        fontWeight: '600',
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        paddingHorizontal: 4,
        marginBottom: 8,
    },
    card: {
        width: '100%',
        borderRadius: 16,
        overflow: 'hidden',
    },
    divider: {
        height: 1,
        marginLeft: 64,
    },
})
