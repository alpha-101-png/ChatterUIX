import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { type GestureResponderEvent, Pressable, Text, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import Animated from 'react-native-reanimated'
import { useShallow } from 'zustand/react/shallow'

import { AppSettings } from '@lib/constants/appSettings'
import { useChatBubbleStyle } from '@lib/hooks/useChatBubbleStyle'
import { useAppMode } from '@lib/state/AppMode'
import { ChatMessage } from '@lib/state/chat'
import { useChatActionsState } from '@lib/state/components/ChatControls'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerLightImpactHaptic } from '@lib/utils/haptics'

import { useMessageActionAnchor } from './ChatActionAnchor'
import ChatAttachments from './ChatAttachments'
import ChatSwipes from './ChatSwipes'
import ChatText from './ChatText'
import ChatTextLast from './ChatTextLast'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

const LONG_PRESS_SUPPRESS_MS = 400
const PRESS_MOVE_SLOP = 12

type ChatTextProps = {
    index: number
    isGenerating: boolean
    isLastMessage: boolean
    isGreeting: boolean
    entry: ChatMessage
}

const ChatBubble: React.FC<ChatTextProps> = ({
    index,
    isGenerating,
    entry,
    isLastMessage,
    isGreeting,
}) => {
    const bubbleStyle = useChatBubbleStyle(entry.is_user)
    const anchorRef = useMessageActionAnchor(entry.id)
    const { t } = useTranslation()
    const { appMode } = useAppMode()
    const [showTPS] = useMMKVBoolean(AppSettings.ShowTokenPerSecond)
    const { color, spacing, fontSize } = Theme.useTheme()

    const { setShowOptions } = useChatActionsState(
        useShallow((state) => ({
            setShowOptions: state.setActiveIndex,
        }))
    )

    const pressOriginRef = useRef<{ time: number; pageX: number; pageY: number } | null>(null)

    const swipe = entry.swipes[0]
    if (!entry || !swipe) return

    const handlePressIn = (event: GestureResponderEvent) => {
        pressOriginRef.current = {
            time: Date.now(),
            pageX: event?.nativeEvent?.pageX ?? 0,
            pageY: event?.nativeEvent?.pageY ?? 0,
        }
    }

    const handlePress = (event?: GestureResponderEvent) => {
        const origin = pressOriginRef.current
        pressOriginRef.current = null
        if (origin) {
            const elapsed = Date.now() - origin.time
            const pageX = event?.nativeEvent?.pageX ?? origin.pageX
            const pageY = event?.nativeEvent?.pageY ?? origin.pageY
            // Suppress single-tap action menu when releasing a native text-selection long-press or drag.
            if (
                elapsed >= LONG_PRESS_SUPPRESS_MS ||
                Math.hypot(pageX - origin.pageX, pageY - origin.pageY) > PRESS_MOVE_SLOP
            ) {
                return
            }
        }
        if (!isGenerating) {
            triggerLightImpactHaptic()
        }
        setShowOptions(isGenerating ? undefined : entry.id, entry)
    }

    const showSwipe = !entry.is_user && isLastMessage
    const timings = swipe.timings
    return (
        <View>
            <AnimatedPressable
                ref={anchorRef}
                collapsable={false}
                onPressIn={handlePressIn}
                onPress={handlePress}
                style={[bubbleStyle, { marginBottom: showSwipe ? 0 : 4 }]}>
                {isLastMessage ? (
                    <ChatTextLast isGenerating={isGenerating} swipe={swipe} />
                ) : (
                    <ChatText swipeText={swipe.swipe} reasoning={swipe.reasoning?.content} />
                )}
                {(entry.attachments.length > 0 || (showTPS && appMode === 'local' && timings)) && (
                    <View style={{ paddingHorizontal: spacing.m, paddingBottom: spacing.sm }}>
                        <ChatAttachments entry={entry} />
                        <View
                            style={{
                                flexDirection: 'row',
                            }}>
                            {showTPS && appMode === 'local' && timings && (
                                <Text
                                    style={{
                                        color: color.chat.metadata,
                                        fontWeight: '300',
                                        textAlign: 'right',
                                        fontSize: fontSize.s,
                                    }}>
                                    {t('chat.bubble.promptSpeed', {
                                        tokens: getFiniteValue(timings.prompt_per_second),
                                        seconds: getFiniteValue(timings.prompt_ms / 1000),
                                    })}
                                    {t('chat.bubble.textGenerationSpeed', {
                                        tokens: getFiniteValue(timings.predicted_per_second),
                                        seconds: getFiniteValue(timings.predicted_ms / 1000),
                                    })}
                                </Text>
                            )}
                        </View>
                    </View>
                )}
            </AnimatedPressable>
            {showSwipe && (
                <ChatSwipes swipe={swipe} isGenerating={isGenerating} isGreeting={isGreeting} />
            )}
        </View>
    )
}

const getFiniteValue = (value: number | null) => {
    if (!value || !isFinite(value)) return (0).toFixed(2)
    return value.toFixed(2)
}

export default ChatBubble
