import AntDesign, { AntDesignIconName } from '@react-native-vector-icons/ant-design/static'
import { Href, usePathname, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated, { Easing, FadeInUp, SlideInLeft } from 'react-native-reanimated'

import ActiveLorebookDot from '@components/lorebooks/ActiveLorebookDot'
import Drawer from '@components/views/Drawer'
import { EdgeFadeScrollView } from '@components/views/EdgeFade'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { AppSettings } from '@lib/constants/appSettings'
import { useAppMode } from '@lib/state/AppMode'
import { useActiveLorebooks } from '@lib/state/lorebooks'
import { getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'
import { useLorebookInfoState } from '@screens/LorebookManagerScreen/LorebookInfo'

type ButtonData = {
    name: string
    path: Href
    icon?: AntDesignIconName
    expandableLorebooks?: boolean
}

type DrawerButtonProps = {
    item: ButtonData
    index: number
}

const ActiveLorebooksSubmenu = () => {
    const { t } = useTranslation()
    const router = useRouter()
    const pathname = usePathname()
    const { color } = Theme.useTheme()
    const styles = useStyles()
    const hairlineColor = getSurfaceHairlineColor(color)
    const { hasOpenChat, activeLorebooks } = useActiveLorebooks()

    const handleOpenLorebook = (lorebookId: number) => {
        triggerSelectionHaptic()
        useLorebookInfoState.getState().setId(lorebookId)
        Drawer.useDrawerStore.getState().setShow(Drawer.ID.SETTINGS, false)
        if (pathname !== '/lorebooks/info') {
            router.push('/lorebooks/info')
        }
    }

    if (activeLorebooks.length === 0) {
        return (
            <View style={layoutStyles.submenuContainer}>
                <View style={layoutStyles.submenuRow}>
                    <Animated.View
                        entering={FadeInUp.duration(150).easing(Easing.out(Easing.exp))}
                        style={[
                            layoutStyles.guideLine,
                            { borderColor: hairlineColor, maxHeight: '50%' },
                        ]}
                    />
                    <View style={layoutStyles.submenuItemWrapper}>
                        <Text
                            numberOfLines={1}
                            ellipsizeMode="tail"
                            style={styles.emptySubmenuText}>
                            {hasOpenChat
                                ? t('navigation.lorebooksNoneActive', 'No active lorebooks')
                                : t('navigation.lorebooksNoChatOpen', 'No chat open')}
                        </Text>
                    </View>
                </View>
            </View>
        )
    }

    return (
        <View style={layoutStyles.submenuContainer}>
            {activeLorebooks.map((lorebook, subIndex) => {
                const isLast = subIndex === activeLorebooks.length - 1
                return (
                    <View key={lorebook.id} style={layoutStyles.submenuRow}>
                        <Animated.View
                            entering={FadeInUp.duration(150).easing(Easing.out(Easing.exp))}
                            style={[
                                layoutStyles.guideLine,
                                {
                                    borderColor: hairlineColor,
                                    maxHeight: isLast ? '50%' : 'auto',
                                },
                            ]}
                        />
                        <Animated.View
                            entering={FadeInUp.duration(150).easing(Easing.out(Easing.exp))}
                            style={layoutStyles.submenuItemWrapper}>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={lorebook.name}
                                onPress={() => handleOpenLorebook(lorebook.id)}
                                style={({ pressed }) => [
                                    styles.submenuItemButton,
                                    pressed && layoutStyles.pressed,
                                ]}>
                                <ActiveLorebookDot size={6} />
                                <Text
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                    style={styles.submenuItemText}>
                                    {lorebook.name}
                                </Text>
                            </Pressable>
                        </Animated.View>
                    </View>
                )
            })}
        </View>
    )
}

const DrawerButton = ({ item, index }: DrawerButtonProps) => {
    const { t } = useTranslation()
    const styles = useStyles()
    const router = useRouter()
    const [expanded, setExpanded] = useState(false)
    const { color } = Theme.useTheme()
    const springPress = useSpringPress()

    if (item.expandableLorebooks) {
        return (
            <Animated.View
                entering={SlideInLeft.duration(360 + index * 25)
                    .withInitialValues({ originX: index * -120 - 320 })
                    .easing(Easing.out(Easing.exp))}>
                <View style={styles.splitRow}>
                    <AnimatedPressable
                        accessibilityRole="button"
                        accessibilityLabel={item.name}
                        onPressIn={springPress.onPressIn}
                        onPressOut={springPress.onPressOut}
                        style={[styles.splitRowMain, springPress.animatedStyle]}
                        onPress={() => {
                            triggerSelectionHaptic()
                            router.push(item.path)
                        }}>
                        <View style={styles.rowLeft}>
                            <AntDesign
                                size={19}
                                name={item.icon ?? 'question'}
                                color={color.text._400}
                            />
                            <Text style={styles.rowText} numberOfLines={1}>
                                {item.name}
                            </Text>
                        </View>
                    </AnimatedPressable>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t(
                            'navigation.lorebooksToggleActive',
                            'Toggle active lorebooks'
                        )}
                        accessibilityState={{ expanded }}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        onPress={() => {
                            triggerSelectionHaptic()
                            setExpanded((current) => !current)
                        }}
                        style={({ pressed }) => [
                            styles.chevronButton,
                            pressed && layoutStyles.pressed,
                        ]}>
                        <AntDesign
                            size={13}
                            name={expanded ? 'up' : 'down'}
                            color={color.text._400}
                        />
                    </Pressable>
                </View>
                {expanded && <ActiveLorebooksSubmenu />}
            </Animated.View>
        )
    }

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
                    router.push(item.path)
                }}>
                <View style={styles.rowLeft}>
                    <AntDesign size={19} name={item.icon ?? 'question'} color={color.text._400} />
                    <Text style={styles.rowText} numberOfLines={1}>
                        {item.name}
                    </Text>
                </View>
            </AnimatedPressable>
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
                    <DrawerButton
                        key={`${String(item.path)}:${item.name}`}
                        item={item}
                        index={index}
                    />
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
    guideLine: {
        width: 22,
        borderRightWidth: StyleSheet.hairlineWidth,
    },
    submenuItemWrapper: {
        flex: 1,
        minWidth: 0,
    },
    pressed: {
        opacity: 0.72,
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
            minWidth: 0,
        },

        rowButton: {
            paddingHorizontal: spacing.xl,
            paddingVertical: 11,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },

        splitRow: {
            flexDirection: 'row',
            alignItems: 'center',
        },

        splitRowMain: {
            flex: 1,
            minWidth: 0,
            paddingLeft: spacing.xl,
            paddingRight: 8,
            paddingVertical: 11,
            flexDirection: 'row',
            alignItems: 'center',
        },

        chevronButton: {
            paddingLeft: 8,
            paddingRight: spacing.xl,
            paddingVertical: 11,
            alignItems: 'center',
            justifyContent: 'center',
        },

        submenuItemButton: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 10,
            paddingLeft: 12,
            paddingRight: spacing.xl,
            paddingVertical: 8,
        },

        submenuItemText: {
            fontSize: fontSize.m,
            fontWeight: '500',
            color: color.text._200,
            flexShrink: 1,
        },

        emptySubmenuText: {
            fontSize: fontSize.s,
            color: color.text._500,
            paddingLeft: 12,
            paddingRight: spacing.xl,
            paddingVertical: 8,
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
        name: t('summary.settings'),
        path: '/summarySettings',
        icon: 'file-text',
    },
    {
        name: t('navigation.lorebooks'),
        path: '/lorebooks',
        icon: 'book',
        expandableLorebooks: true,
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
