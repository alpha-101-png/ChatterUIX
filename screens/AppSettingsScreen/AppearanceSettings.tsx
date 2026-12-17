import { setBackgroundColorAsync } from 'expo-system-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, View, useColorScheme } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import { SafeAreaView } from 'react-native-safe-area-context'

import HorizontalSelector from '@components/input/HorizontalSelector'
import ThemedSwitchRow from '@components/input/ThemedSwitchRow'
import ChatAppearancePreview from '@components/settings/ChatAppearancePreview'
import ChatFontSettings from '@components/settings/ChatFontSettings'
import ThemePicker, { type ThemeTarget } from '@components/settings/ThemePicker'
import SectionTitle from '@components/text/SectionTitle'
import TText from '@components/text/TText'
import HeaderTitle from '@components/views/HeaderTitle'
import { AppSettings, AppSettingsDefault } from '@lib/constants/appSettings'
import { Characters } from '@lib/state/characters'
import { ChatStyle } from '@lib/state/ChatStyle'
import { Theme, ThemePreview } from '@lib/theme/ThemeManager'

import StyleSettings from './StyleSettings'

const AppearanceSettings = () => {
    const { t } = useTranslation()
    const system = useColorScheme()
    const [target, setTarget] = useState<ThemeTarget>(system === 'dark' ? 'dark' : 'light')
    const [background, setBackground] = useState<'app' | 'character'>('app')
    const { color } = Theme.useTheme()
    const themes = Theme.useColorState()
    const previewName = themes.useSystemDarkMode
        ? target === 'dark'
            ? themes.darkColorName
            : themes.lightColorName
        : themes.colorName
    const previewTheme = Theme.resolveColor(previewName, themes.customColors)
    const hasCharacterBackground = Characters.useCharacterState(
        (state) => !!state.card?.background_image
    )
    const textStyle = ChatStyle.useChatStyle()
    const [wide, setWide] = useMMKVBoolean(AppSettings.WideChatMode)
    const [alternate, setAlternate] = useMMKVBoolean(AppSettings.AlternatingChatMode)
    const [transparentChatUI, setTransparentChatUI] = useMMKVBoolean(AppSettings.TransparentChatUI)
    const [transparentChatInput, setTransparentChatInput] = useMMKVBoolean(
        AppSettings.TransparentChatInput
    )
    const [hapticFeedbackEnabled, setHapticFeedbackEnabled] = useMMKVBoolean(
        AppSettings.HapticFeedbackEnabled
    )
    useEffect(() => {
        void setBackgroundColorAsync(color.neutral._100)
    }, [color.neutral._100])
    return (
        <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
            <HeaderTitle title={t('settings.categories.appearance.title')} />
            <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
                <View style={{ paddingHorizontal: 16, rowGap: 24 }}>
                    <ThemePicker target={target} onTargetChange={setTarget} />
                    <View
                        style={{
                            backgroundColor: color.neutral._100,
                        }}>
                        <ThemePreview color={previewTheme}>
                            <ChatAppearancePreview
                                characterBackground={background === 'character'}
                            />
                        </ThemePreview>
                    </View>

                    <View
                        style={{
                            borderTopWidth: 1,
                            borderTopColor: color.neutral._300,
                            paddingTop: 20,
                            rowGap: 12,
                        }}>
                        <SectionTitle>{t('settings.chatstyle.title')}</SectionTitle>
                        <HorizontalSelector
                            label={t('settings.chatstyle.fontSize')}
                            values={ChatStyle.SIZES.map((value) => ({
                                value: value,
                                label: value.toUpperCase(),
                            }))}
                            selected={textStyle.fontSize}
                            onPress={textStyle.setFontSize}
                        />
                        <HorizontalSelector
                            label={t('settings.chatstyle.fontWeight')}
                            values={ChatStyle.WEIGHTS.map((value) => ({
                                value: value,
                                label: value,
                            }))}
                            selected={textStyle.textWeight}
                            onPress={textStyle.setTextWeight}
                        />
                        <ChatFontSettings />
                        <ThemedSwitchRow
                            label={t('settings.chatwindow.wideChat')}
                            description={t('settings.chatwindow.wideChatDescription')}
                            value={wide}
                            onChangeValue={setWide}
                        />
                        <ThemedSwitchRow
                            label={t('settings.chatwindow.alternatePositions')}
                            description={t('settings.chatwindow.alternatePositionsDescription')}
                            value={alternate}
                            onChangeValue={setAlternate}
                        />
                        <ThemedSwitchRow
                            label={t('settings.appearance.transparentChatUI')}
                            description={t('settings.appearance.transparentChatUIDescription')}
                            value={
                                transparentChatUI ??
                                AppSettingsDefault[AppSettings.TransparentChatUI]
                            }
                            onChangeValue={setTransparentChatUI}
                        />
                        <ThemedSwitchRow
                            label={t('settings.appearance.transparentChatInput')}
                            description={t('settings.appearance.transparentChatInputDescription')}
                            value={
                                transparentChatInput ??
                                AppSettingsDefault[AppSettings.TransparentChatInput]
                            }
                            onChangeValue={setTransparentChatInput}
                        />
                        <ThemedSwitchRow
                            label={t('settings.appearance.hapticFeedback', 'Haptic Feedback')}
                            description={t(
                                'settings.appearance.hapticFeedbackDescription',
                                'Provide subtle tactile feedback when toggling switches, navigating, and sending messages.'
                            )}
                            value={
                                hapticFeedbackEnabled ??
                                AppSettingsDefault[AppSettings.HapticFeedbackEnabled]
                            }
                            onChangeValue={setHapticFeedbackEnabled}
                        />
                    </View>
                    <View
                        style={{
                            borderTopWidth: 1,
                            borderTopColor: color.neutral._300,
                            paddingTop: 20,
                        }}>
                        <StyleSettings />
                        {hasCharacterBackground && (
                            <View style={{ marginTop: 12, rowGap: 8 }}>
                                <HorizontalSelector
                                    selected={background}
                                    onPress={setBackground}
                                    values={[
                                        {
                                            value: 'app',
                                            label: t('settings.appearance.appBackground'),
                                        },
                                        {
                                            value: 'character',
                                            label: t('settings.appearance.characterBackground'),
                                        },
                                    ]}
                                    label={t('settings.appearance.previewBackground')}
                                />
                                <TText color="400" size={12}>
                                    {t('settings.appearance.backgroundOverride')}
                                </TText>
                            </View>
                        )}
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    )
}

export default AppearanceSettings
