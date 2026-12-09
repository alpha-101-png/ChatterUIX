import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import appConfig from '@appconfig'
import GuideHost from '@components/guides/GuideHost'
import GuideTarget from '@components/guides/GuideTarget'
import Drawer from '@components/views/Drawer'
import { AppSettings } from '@lib/constants/appSettings'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

import ActiveConnectionPill from './ActiveConnectionPill'
import AppModeToggle from './AppModeToggle'
import RouteList from './RouteList'
import UserInfo from './UserInfo'

const SettingsDrawer = () => {
    const { t } = useTranslation()
    const insets = useSafeAreaInsets()
    const { color, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const [devMode] = useMMKVBoolean(AppSettings.DevMode)

    const versionLabel = `${t('settings.buildBadge.appName', 'FE Alpha')} ${t(
        'settings.buildBadge.version',
        {
            version: appConfig.expo.version,
            defaultValue: 'v{{version}}',
        }
    )}`

    return (
        <Drawer.Body
            drawerID={Drawer.ID.SETTINGS}
            drawerStyle={styles.drawer}>
            <GuideHost id="main-drawer" />
            <GuideTarget id="drawer.persona">
                <UserInfo />
            </GuideTarget>
            <AppModeToggle />
            <ActiveConnectionPill />
            <GuideTarget id="drawer.options" style={{ flex: 1 }}>
                <RouteList />
            </GuideTarget>
            <View
                style={[
                    styles.footer,
                    {
                        borderTopColor: hairlineColor,
                        paddingBottom: Math.max(insets.bottom, 12),
                    },
                ]}>
                <View
                    style={[
                        styles.footerBadge,
                        {
                            backgroundColor: color.neutral._200,
                            borderColor: hairlineColor,
                        },
                    ]}>
                    <Text style={[styles.footerBadgeText, { color: color.text._400, fontSize: fontSize.s }]}>
                        {versionLabel}
                    </Text>
                </View>
                {(__DEV__ || devMode) && (
                    <Text style={[styles.devLabel, { color: color.text._400 }]}>
                        {t('common.labels.devMode')}
                    </Text>
                )}
            </View>
        </Drawer.Body>
    )
}

export default SettingsDrawer

const styles = StyleSheet.create({
    drawer: {
        width: '76%',
        maxWidth: 320,
    },
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    footerBadge: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
    },
    footerBadgeText: {
        fontWeight: '500',
    },
    devLabel: {
        fontSize: 11,
        fontWeight: '600',
    },
})
