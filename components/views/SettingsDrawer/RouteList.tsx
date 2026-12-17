import AntDesign, { AntDesignIconName } from '@react-native-vector-icons/ant-design/static'
import { Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated, { Easing, FadeInUp, SlideInLeft } from 'react-native-reanimated'

import { EdgeFadeScrollView } from '@components/views/EdgeFade'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { AppSettings } from '@lib/constants/appSettings'
import { useAppMode } from '@lib/state/AppMode'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

type ButtonData = {
    name: string
    path: Href | ButtonData[]
    icon?: AntDesignIconName
}

type DrawerButtonProps = {
    item: ButtonData
    index: number
}

const DrawerButton = ({ item, index }: DrawerButtonProps) => {
    const styles = useStyles()
    const router = useRouter()
    const [expanded, setExpanded] = useState(false)
    const { color } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const springPress = useSpringPress()

    return (
        <Animated.View
            entering={SlideInLeft.duration(360 + index * 25)
                .withInitialValues({ originX: index * -120 - 320 })
                .easing(Easing.out(Easing.exp))}>
            <AnimatedPressable
                onPressIn={springPress.onPressIn}
                onPressOut={springPress.onPressOut}
                style={[styles.rowButton, springPress.animatedStyle]}
                onPress={() => {
                    triggerSelectionHaptic()
                    if (Array.isArray(item.path)) setExpanded(!expanded)
                    else router.push(item.path)
                }}>
                <View style={styles.rowLeft}>
                    <AntDesign size={19} name={item.icon ?? 'question'} color={color.text._400} />
                    <Text style={styles.rowText} numberOfLines={1}>
                        {item.name}
                    </Text>
                </View>
                {Array.isArray(item.path) && (
                    <AntDesign
                        size={13}
                        name={expanded ? 'up' : 'down'}
                        color={color.text._400}
                    />
                )}
            </AnimatedPressable>
            {Array.isArray(item.path) && expanded && (
                <View style={layoutStyles.submenuContainer}>
                    {item.path.map((subitem, subIndex) => (
                        <View key={`${subitem.name}-${subIndex}`} style={layoutStyles.submenuRow}>
                            <Animated.View
                                entering={FadeInUp.duration(150).easing(Easing.out(Easing.exp))}
                                style={{
                                    width: 22,
                                    borderRightWidth: StyleSheet.hairlineWidth,
                                    borderColor: hairlineColor,
                                    maxHeight:
                                        Array.isArray(item.path) && item.path.length - 1 === subIndex
                                            ? '50%'
                                            : 'auto',
                                }}
                            />
                            <View style={{ flex: 1 }}>
                                <DrawerButton item={subitem} index={subIndex} />
                            </View>
                        </View>
                    ))}
                </View>
            )}
        </Animated.View>
    )
}

const RouteList = () => {
    const { t } = useTranslation()
    const { color } = Theme.useTheme()
    const styles = useStyles()
    const hairlineColor = getSurfaceHairlineColor(color)
    const [devMode] = useMMKVBoolean(AppSettings.DevMode)
    const { appMode } = useAppMode()

    const primaryPaths = getPrimaryPaths(appMode === 'remote', t)
    const utilityPaths = getUtilityPaths(t)
    const testScreensLink: ButtonData = {
        name: t('navigation.dev_tests'),
        path: '/testScreens',
        icon: 'experiment',
    }
    const visibleUtilities = __DEV__ || devMode ? [...utilityPaths, testScreensLink] : utilityPaths

    return (
        <EdgeFadeScrollView
            containerStyle={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={layoutStyles.scrollContent}>
            <View style={layoutStyles.sectionGroup}>
                <Text style={styles.sectionHeader} numberOfLines={1}>
                    {t('navigation.sections.modelAndPrompt', 'MODEL & PROMPT')}
                </Text>
                {primaryPaths.map((item, index) => (
                    <DrawerButton key={`${String(item.path)}:${item.name}`} item={item} index={index} />
                ))}
            </View>

            <View style={layoutStyles.bottomUtilitySection}>
                <View style={[layoutStyles.divider, { backgroundColor: hairlineColor }]} />
                <View style={layoutStyles.sectionGroup}>
                    <Text style={styles.sectionHeader} numberOfLines={1}>
                        {t('navigation.sections.app', 'APP')}
                    </Text>
                    {visibleUtilities.map((item, index) => (
                        <DrawerButton
                            key={`${String(item.path)}:${item.name}`}
                            item={item}
                            index={primaryPaths.length + index}
                        />
                    ))}
                </View>
            </View>
        </EdgeFadeScrollView>
    )
}

export default RouteList

const layoutStyles = StyleSheet.create({
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'space-between',
        paddingVertical: 4,
    },
    sectionGroup: {
        rowGap: 2,
    },
    bottomUtilitySection: {
        marginTop: 8,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginHorizontal: 16,
        marginBottom: 8,
    },
    submenuContainer: {
        paddingLeft: 8,
    },
    submenuRow: {
        flexDirection: 'row',
    },
})

const useStyles = () => {
    const { color, spacing, fontSize } = Theme.useTheme()
    return StyleSheet.create({
        sectionHeader: {
            paddingHorizontal: spacing.xl,
            paddingTop: 6,
            paddingBottom: 4,
            fontSize: 11,
            fontWeight: '600',
            letterSpacing: 0.8,
            textTransform: 'uppercase',
            color: color.text._500,
        },

        rowText: {
            fontSize: fontSize.l,
            fontWeight: '500',
            color: color.text._100,
            flexShrink: 1,
        },

        rowLeft: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 14,
            flex: 1,
        },

        rowButton: {
            paddingHorizontal: spacing.xl,
            paddingVertical: 11,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
    })
}

const getPrimaryPaths = (remote: boolean, t: (input: string) => string): ButtonData[] => [
    remote
        ? {
              name: t('navigation.api'),
              path: '/connections',
              icon: 'link',
          }
        : {
              name: t('navigation.models'),
              path: '/models',
              icon: 'branches',
          },
    {
        name: t('navigation.sampler'),
        path: '/samplers',
        icon: 'control',
    },
    {
        name: t('navigation.formatting'),
        path: '/formatting',
        icon: 'profile',
    },
    {
        name: t('navigation.dataSources'),
        path: [
            {
                name: t('summary.settings'),
                path: '/summarySettings',
                icon: 'file-text',
            },
            {
                name: t('navigation.lorebooks'),
                path: '/lorebooks',
                icon: 'book',
            },
        ],
        icon: 'file-search',
    },
    {
        name: t('navigation.tts'),
        path: '/tts',
        icon: 'sound',
    },
]

const getUtilityPaths = (t: (input: string) => string): ButtonData[] => [
    {
        name: t('navigation.settings'),
        path: '/settings',
        icon: 'setting',
    },
    {
        name: t('navigation.logs'),
        path: '/logs',
        icon: 'code',
    },
    {
        name: t('navigation.about'),
        path: '/about',
        icon: 'info-circle',
    },
]
