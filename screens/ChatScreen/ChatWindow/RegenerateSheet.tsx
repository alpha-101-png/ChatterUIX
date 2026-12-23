import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native'

import FadeBackrop from '@components/views/FadeBackdrop'
import { getContrastingColor, getSurfaceHairlineColor, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { triggerLightImpactHaptic, triggerSelectionHaptic } from '@lib/utils/haptics'

export type RegenerateChipKey = 'shorter' | 'longer' | 'moreDialogue' | 'moreDramatic'

export const REGENERATE_PRESETS: {
    key: RegenerateChipKey
    labelKey: string
    instructionKey: string
    fallbackLabel: string
    fallbackInstruction: string
}[] = [
    {
        key: 'shorter',
        labelKey: 'chat.regenerate.chips.shorter',
        instructionKey: 'chat.regenerate.chipInstructions.shorter',
        fallbackLabel: 'Shorter',
        fallbackInstruction: 'Make the reply shorter and more concise.',
    },
    {
        key: 'longer',
        labelKey: 'chat.regenerate.chips.longer',
        instructionKey: 'chat.regenerate.chipInstructions.longer',
        fallbackLabel: 'Longer',
        fallbackInstruction: 'Make the reply longer and more detailed.',
    },
    {
        key: 'moreDialogue',
        labelKey: 'chat.regenerate.chips.moreDialogue',
        instructionKey: 'chat.regenerate.chipInstructions.moreDialogue',
        fallbackLabel: 'More dialogue',
        fallbackInstruction: 'Include more dialogue.',
    },
    {
        key: 'moreDramatic',
        labelKey: 'chat.regenerate.chips.moreDramatic',
        instructionKey: 'chat.regenerate.chipInstructions.moreDramatic',
        fallbackLabel: 'More dramatic',
        fallbackInstruction: 'Make the tone more dramatic.',
    },
]

/**
 * Toggles a concise preset instruction cleanly inside the multiline instruction text
 * so multiple chips can be combined or freely edited.
 */
export const toggleRegenerateInstruction = (current: string, phrase: string): string => {
    const cleanPhrase = phrase.trim()
    if (!cleanPhrase) return current
    const lines = current
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    const existsIndex = lines.findIndex((line) => line.toLowerCase() === cleanPhrase.toLowerCase())
    if (existsIndex >= 0) {
        lines.splice(existsIndex, 1)
        return lines.join('\n')
    }
    return [...lines, cleanPhrase].join('\n')
}

export const isInstructionPhraseActive = (current: string, phrase: string): boolean => {
    const target = phrase.trim().toLowerCase()
    if (!target) return false
    return current
        .split('\n')
        .map((line) => line.trim().toLowerCase())
        .includes(target)
}

type RegenerateSheetProps = {
    visible: boolean
    onClose: () => void
    onConfirm: (instruction?: string) => void
}

const RegenerateSheet: React.FC<RegenerateSheetProps> = ({ visible, onClose, onConfirm }) => {
    const { t } = useTranslation()
    const { color, borderRadius, fontSize, spacing } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    const chatFontFamily = useChatFontFamily()
    const [instruction, setInstruction] = useState('')

    const handleClose = () => {
        setInstruction('')
        onClose()
    }

    const handleConfirm = () => {
        const trimmed = instruction.trim()
        triggerLightImpactHaptic()
        setInstruction('')
        onClose()
        onConfirm(trimmed.length > 0 ? trimmed : undefined)
    }

    const fontStyle = chatFontFamily ? { fontFamily: chatFontFamily } : undefined
    const primaryInk = getContrastingColor(color.primary._500)

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={handleClose}>
            <FadeBackrop handleOverlayClick={handleClose} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                pointerEvents="box-none"
                style={styles.overlay}>
                <View
                    style={[
                        styles.card,
                        {
                            backgroundColor: color.neutral._200,
                            borderColor: hairlineColor,
                            borderRadius: borderRadius.xl,
                            padding: spacing.xl,
                            rowGap: spacing.l,
                        },
                    ]}>
                    <Text
                        style={[
                            styles.title,
                            { color: color.text._100, fontSize: fontSize.xl },
                            fontStyle,
                        ]}>
                        {t('chat.regenerate.title', 'Regenerate Reply')}
                    </Text>

                    <View style={styles.chipRow}>
                        {REGENERATE_PRESETS.map((preset) => {
                            const label = t(preset.labelKey, preset.fallbackLabel)
                            const phrase = t(preset.instructionKey, preset.fallbackInstruction)
                            const active = isInstructionPhraseActive(instruction, phrase)
                            return (
                                <Pressable
                                    key={preset.key}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: active }}
                                    onPress={() => {
                                        triggerSelectionHaptic()
                                        setInstruction((current) =>
                                            toggleRegenerateInstruction(current, phrase)
                                        )
                                    }}
                                    style={[
                                        styles.chip,
                                        {
                                            backgroundColor: active
                                                ? withAlpha(color.primary._500, 0.2)
                                                : color.neutral._100,
                                            borderColor: active
                                                ? color.primary._500
                                                : hairlineColor,
                                        },
                                    ]}>
                                    <Text
                                        style={[
                                            styles.chipLabel,
                                            {
                                                color: active
                                                    ? color.primary._500
                                                    : color.text._200,
                                                fontSize: fontSize.s,
                                            },
                                            fontStyle,
                                        ]}>
                                        {label}
                                    </Text>
                                </Pressable>
                            )
                        })}
                    </View>

                    <View
                        style={[
                            styles.inputWrapper,
                            {
                                backgroundColor: color.neutral._100,
                                borderColor: hairlineColor,
                                borderRadius: borderRadius.l,
                            },
                        ]}>
                        <TextInput
                            value={instruction}
                            onChangeText={setInstruction}
                            placeholder={t(
                                'chat.regenerate.placeholder',
                                'Optional instruction to tailor this reply...'
                            )}
                            placeholderTextColor={color.text._500}
                            multiline
                            textAlignVertical="top"
                            style={[
                                styles.input,
                                {
                                    color: color.text._100,
                                    fontSize: fontSize.m,
                                },
                                fontStyle,
                            ]}
                        />
                        {instruction.length > 0 && (
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={t('common.actions.clear', 'Clear')}
                                onPress={() => {
                                    triggerSelectionHaptic()
                                    setInstruction('')
                                }}
                                style={[
                                    styles.clearButton,
                                    { backgroundColor: color.neutral._200 },
                                ]}>
                                <AntDesign name="close" size={14} color={color.text._400} />
                            </TouchableOpacity>
                        )}
                    </View>

                    <View style={styles.actions}>
                        <TouchableOpacity
                            accessibilityRole="button"
                            onPress={handleClose}
                            style={[
                                styles.actionButton,
                                {
                                    backgroundColor: color.neutral._100,
                                    borderColor: hairlineColor,
                                    borderWidth: StyleSheet.hairlineWidth,
                                    borderRadius: borderRadius.l,
                                },
                            ]}>
                            <Text
                                style={[
                                    styles.actionLabel,
                                    { color: color.text._300, fontSize: fontSize.m },
                                    fontStyle,
                                ]}>
                                {t('common.actions.cancel', 'Cancel')}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            accessibilityRole="button"
                            onPress={handleConfirm}
                            style={[
                                styles.actionButton,
                                {
                                    backgroundColor: color.primary._500,
                                    borderRadius: borderRadius.l,
                                },
                            ]}>
                            <Text
                                style={[
                                    styles.actionLabel,
                                    { color: primaryInk, fontSize: fontSize.m },
                                    fontStyle,
                                ]}>
                                {t('chat.regenerate.confirm', 'Regenerate')}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    )
}

export default RegenerateSheet

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
    },
    card: {
        width: '100%',
        maxWidth: 420,
        borderWidth: StyleSheet.hairlineWidth,
    },
    title: {
        fontWeight: '600',
    },
    chipRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    chip: {
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
    },
    chipLabel: {
        fontWeight: '500',
    },
    inputWrapper: {
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 12,
        paddingVertical: 10,
        minHeight: 84,
        maxHeight: 160,
        position: 'relative',
    },
    input: {
        minHeight: 64,
        maxHeight: 140,
        paddingRight: 28,
        paddingTop: 0,
        paddingBottom: 0,
    },
    clearButton: {
        position: 'absolute',
        top: 8,
        right: 8,
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actions: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        columnGap: 10,
    },
    actionButton: {
        paddingHorizontal: 16,
        paddingVertical: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionLabel: {
        fontWeight: '600',
    },
})
