import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import ThemedButton from '@components/buttons/ThemedButton'
import SectionTitle from '@components/text/SectionTitle'
import TText from '@components/text/TText'
import { ChatStyle } from '@lib/state/ChatStyle'
import { getContrastingColor, getSurfaceHairlineColor } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import {
    importCustomFont,
    loadSavedCustomFont,
    removeCustomFont,
    useChatFontFamily,
    useCustomFontRuntime,
} from '@lib/utils/chatFont'

const FONT_PRESET_FALLBACK: readonly ChatStyle.ChatFontPreset[] = [
    'default',
    'sans',
    'serif',
    'mono',
    'custom',
]

const ChatFontSettings = () => {
    const { t } = useTranslation()
    const { color, spacing, borderRadius, fontSize: themeFontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const chatStyle = ChatStyle.useChatStyle()
    const activePreset: ChatStyle.ChatFontPreset = chatStyle?.chatFontPreset ?? 'default'
    const customFontFilename = chatStyle?.customFontFilename ?? null
    const customFontDisplayName = chatStyle?.customFontDisplayName ?? null
    const customFontFamily = chatStyle?.customFontFamily ?? null
    const customFontLoaded = useCustomFontRuntime((state) => state.customFontLoaded)
    const loadedFontFamily = useCustomFontRuntime((state) => state.loadedFontFamily)
    const activeFontFamily = useChatFontFamily()

    const presets = ChatStyle.FONT_PRESETS ?? FONT_PRESET_FALLBACK
    const previewSize = Math.max(
        ChatStyle.MIN_FONT_SIZE,
        14 + (ChatStyle.sizeModifierMap[chatStyle?.fontSize ?? 'm'] ?? 0)
    )

    const presetLabels: Record<ChatStyle.ChatFontPreset, string> = {
        default: t('settings.appearance.font.presets.default', 'Default'),
        sans: t('settings.appearance.font.presets.sans', 'Modern Sans'),
        serif: t('settings.appearance.font.presets.serif', 'Storybook Serif'),
        mono: t('settings.appearance.font.presets.mono', 'Compact Mono'),
        custom: t('settings.appearance.font.presets.custom', 'Custom Font'),
    }

    const handleSelectPreset = (preset: ChatStyle.ChatFontPreset) => {
        if (preset === 'custom') {
            if (!customFontFilename) {
                void importCustomFont()
                return
            }
            if (!customFontLoaded) {
                void loadSavedCustomFont().then((loaded) => {
                    if (loaded) chatStyle?.setChatFontPreset?.('custom')
                })
                return
            }
        }
        chatStyle?.setChatFontPreset?.(preset)
    }

    return (
        <View
            style={[
                styles.card,
                {
                    backgroundColor: color.neutral._200,
                    borderColor: hairlineColor,
                    borderRadius: borderRadius.l,
                    padding: spacing.l,
                    rowGap: spacing.l,
                },
            ]}>
            <View style={{ rowGap: 4 }}>
                <SectionTitle>
                    {t('settings.appearance.font.title', 'Chat Typography & Font')}
                </SectionTitle>
                <TText color="400" size={12}>
                    {t(
                        'settings.appearance.font.description',
                        'Choose a font preset or import a custom .ttf / .otf file for chat bubbles and input.'
                    )}
                </TText>
            </View>

            <View style={styles.pillRow}>
                {presets.map((preset) => {
                    const selected = activePreset === preset
                    const pillFontFamily = ChatStyle.resolveChatFontFamily?.(
                        preset,
                        customFontLoaded,
                        customFontFamily ?? loadedFontFamily
                    )
                    return (
                        <Pressable
                            key={preset}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => handleSelectPreset(preset)}
                            style={({ pressed }) => [
                                styles.presetPill,
                                {
                                    backgroundColor: selected
                                        ? color.primary._500
                                        : color.neutral._100,
                                    borderColor: selected ? color.primary._500 : hairlineColor,
                                    opacity: pressed ? 0.8 : 1,
                                },
                            ]}>
                            <Text
                                style={[
                                    styles.presetLabel,
                                    {
                                        fontSize: themeFontSize.s,
                                        color: selected
                                            ? getContrastingColor(color.primary._500)
                                            : color.text._200,
                                    },
                                    pillFontFamily ? { fontFamily: pillFontFamily } : undefined,
                                ]}>
                                {presetLabels[preset]}
                            </Text>
                        </Pressable>
                    )
                })}
            </View>

            <ThemedButton
                variant="secondary"
                iconName="upload"
                label={t('settings.appearance.font.importButton', 'Import Font File (.ttf / .otf)')}
                onPress={() => {
                    void importCustomFont()
                }}
            />

            {customFontFilename && (
                <View
                    style={[
                        styles.customFileRow,
                        {
                            backgroundColor: color.neutral._100,
                            borderColor: hairlineColor,
                            borderRadius: borderRadius.m,
                            paddingHorizontal: spacing.m,
                            paddingVertical: spacing.sm,
                        },
                    ]}>
                    <AntDesign name="file-text" size={16} color={color.primary._500} />
                    <Text
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        style={[styles.customFileName, { color: color.text._100 }]}>
                        {customFontDisplayName ?? customFontFilename}
                    </Text>
                    <ThemedButton
                        variant="tertiary"
                        level="error"
                        iconName="delete"
                        label={t('settings.appearance.font.removeButton', 'Remove')}
                        onPress={removeCustomFont}
                        viewStyle={{ paddingHorizontal: 8, paddingVertical: 4 }}
                        labelStyle={{ fontSize: 12 }}
                    />
                </View>
            )}

            <View
                style={[
                    styles.previewBox,
                    {
                        backgroundColor: color.neutral._100,
                        borderColor: hairlineColor,
                        borderRadius: borderRadius.m,
                        padding: spacing.l,
                    },
                ]}>
                <TText color="400" size={11}>
                    {t('settings.appearance.font.previewLabel', 'Live Font Preview')}
                </TText>
                <Text
                    style={[
                        {
                            color: color.text._100,
                            fontSize: previewSize,
                            lineHeight: previewSize * 1.45,
                        },
                        activeFontFamily ? { fontFamily: activeFontFamily } : undefined,
                    ]}>
                    {t(
                        'settings.appearance.font.previewSample',
                        '“Every word carries its own rhythm—even across late-night stories.”'
                    )}
                </Text>
                <Text
                    style={[
                        {
                            color: color.text._400,
                            fontSize: Math.max(ChatStyle.MIN_FONT_SIZE, previewSize - 1),
                            fontStyle: 'italic',
                            lineHeight: previewSize * 1.35,
                        },
                        activeFontFamily ? { fontFamily: activeFontFamily } : undefined,
                    ]}>
                    {t(
                        'settings.appearance.font.previewDialogue',
                        'The lantern flickered softly as the next chapter began.'
                    )}
                </Text>
            </View>
        </View>
    )
}

export default ChatFontSettings

const styles = StyleSheet.create({
    card: {
        borderWidth: StyleSheet.hairlineWidth,
    },
    pillRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    presetPill: {
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    presetLabel: {
        fontWeight: '500',
    },
    customFileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: 8,
        borderWidth: StyleSheet.hairlineWidth,
    },
    customFileName: {
        flex: 1,
        fontSize: 13,
        fontWeight: '500',
    },
    previewBox: {
        borderWidth: StyleSheet.hairlineWidth,
        rowGap: 6,
    },
})
