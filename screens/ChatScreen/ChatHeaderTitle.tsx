import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import ThemedIcon from '@components/icons/ThemedIcon'
import { Characters } from '@lib/state/characters'
import { getSurfaceHairlineColor, isLightTheme, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { useChatFontFamily } from '@lib/utils/chatFont'
import { triggerLightImpactHaptic } from '@lib/utils/haptics'

export type ChatHeaderTitleProps = {
    onPress: () => void
}

const ChatHeaderTitle: React.FC<ChatHeaderTitleProps> = ({ onPress }) => {
    const { t } = useTranslation()
    const { color, fontSize, spacing } = Theme.useTheme()
    const light = isLightTheme(color)
    const hairline = getSurfaceHairlineColor(color)
    const chatFontFamily = useChatFontFamily()
    const fontStyle = chatFontFamily ? { fontFamily: chatFontFamily } : undefined

    const { characterName, creatorNotes } = Characters.useCharacterState(
        useShallow((state) => ({
            characterName: state.card?.name ?? '',
            creatorNotes: state.card?.creator_notes ?? '',
        }))
    )

    const trimmedName = characterName.trim()
    if (!trimmedName) return null

    const hasCreatorNotes = creatorNotes.trim().length > 0

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chat.creatorNotes.openAria', {
                name: trimmedName,
                defaultValue: 'View creator notes for {{name}}',
            })}
            onPress={() => {
                triggerLightImpactHaptic()
                onPress()
            }}
            style={({ pressed }) => [
                styles.pill,
                {
                    paddingHorizontal: spacing.m,
                    backgroundColor: pressed
                        ? withAlpha(color.neutral._300, light ? 0.88 : 0.78)
                        : withAlpha(color.neutral._200, light ? 0.82 : 0.72),
                    borderColor: hairline,
                },
            ]}>
            <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                    styles.name,
                    { color: color.text._100, fontSize: fontSize.m },
                    fontStyle,
                ]}>
                {trimmedName}
            </Text>
            {hasCreatorNotes && (
                <ThemedIcon iconName="file-text" size={13} color={color.primary._500} />
            )}
        </Pressable>
    )
}

export default ChatHeaderTitle

const styles = StyleSheet.create({
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        columnGap: 6,
        maxWidth: '100%',
        flexShrink: 1,
        minWidth: 0,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
    },
    name: {
        flexShrink: 1,
        minWidth: 0,
        fontWeight: '600',
        textAlign: 'center',
    },
})
