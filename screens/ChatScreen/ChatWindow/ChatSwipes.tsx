import { useFocusEffect } from 'expo-router'
import React, { useCallback, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
    measure,
    useAnimatedRef,
    useAnimatedStyle,
    useFrameCallback,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated'

import IconButton from '@components/buttons/IconButton'
import { ChatSwipe } from '@db/schema'
import { useCanStartGeneration } from '@lib/engine/generation/hooks'
import { continueResponse, generateResponse, regenerateResponse } from '@lib/engine/Inference'
import { useLiveQueryAsync } from '@lib/hooks/liveQuery'
import { Chats } from '@lib/state/chat'
import { chatSwipeControlBounds } from '@lib/state/components/chatControlBounds'
import { useChatControlLayoutState } from '@lib/state/components/ChatControls'
import { getSurfaceHairlineColor, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

import RegenerateSheet from './RegenerateSheet'

type SwipesProps = {
    isGenerating: boolean
    isGreeting: boolean
    swipe: ChatSwipe
}

const ChatSwipes: React.FC<SwipesProps> = ({ isGenerating, isGreeting, swipe }) => {
    const styles = useStyles()
    const { chatId } = Chats.useChat()
    const canGenerate = useCanStartGeneration(chatId)
    const [regenSheetVisible, setRegenSheetVisible] = useState(false)
    const { data: swipeIdListData } = useLiveQueryAsync(Chats.db.live.swipeIds(swipe.entry_id), {
        key: ['swipe-ids', swipe.entry_id],
        watch: [{ table: 'chat_swipes' }],
    })
    const swipeIdList = swipeIdListData.map((item) => item.id)

    const currentIndex = swipeIdList.indexOf(swipe.id)
    const ref = useAnimatedRef<View>()
    const entryId = swipe.entry_id
    const playerHeight = useChatControlLayoutState((state) => state.playerHeight)
    const stripOpacity = useSharedValue(0.6)
    const stripAnimatedStyle = useAnimatedStyle(() => ({
        opacity: stripOpacity.value,
    }))
    const handleControlPressIn = () => {
        stripOpacity.value = withTiming(1, { duration: 90 })
    }
    const handleControlPressOut = () => {
        stripOpacity.value = withTiming(0.6, { duration: 180 })
    }
    const visible = currentIndex !== -1 && !(isGreeting && swipeIdList.length === 1)
    const frame = useFrameCallback(() => {
        const bounds = measure(ref)
        if (!bounds || bounds.height <= 0 || bounds.width <= 0) {
            chatSwipeControlBounds.set((previous) =>
                previous?.entryId === entryId ? null : previous
            )
            return
        }
        const next = {
            top: Math.round(bounds.pageY),
            bottom: Math.round(bounds.pageY + bounds.height),
            left: Math.round(bounds.pageX),
            right: Math.round(bounds.pageX + bounds.width),
            entryId: entryId,
        }
        const previous = chatSwipeControlBounds.value
        if (
            !previous ||
            previous.entryId !== next.entryId ||
            previous.top !== next.top ||
            previous.bottom !== next.bottom ||
            previous.left !== next.left ||
            previous.right !== next.right
        )
            chatSwipeControlBounds.set(next)
    }, false)
    useFocusEffect(
        useCallback(() => {
            frame.setActive(visible && playerHeight > 0)
            return () => {
                frame.setActive(false)
                chatSwipeControlBounds.set((previous) =>
                    previous?.entryId === entryId ? null : previous
                )
            }
        }, [frame, visible, playerHeight, entryId])
    )

    // return if no list, bad index, or if no alt greetings
    if (!swipeIdList || currentIndex === -1 || (isGreeting && swipeIdList.length === 1)) return

    const handleSwipeLeft = () => {
        if (!canGenerate) return
        if (currentIndex <= 0) return
        const newSwipeId = swipeIdList[currentIndex - 1]
        if (newSwipeId) {
            triggerSelectionHaptic()
            Chats.db.update.activeSwipe(newSwipeId)
        }
    }

    const handleSwipeRight = (message: string) => {
        if (!canGenerate) return
        if (currentIndex >= swipeIdList.length - 1) {
            const newSwipe = Chats.actions.createSwipe(
                swipe.entry_id,
                message,
                message ? { sourceSwipeId: swipe.id } : {}
            )
            if (!newSwipe) return
            triggerSelectionHaptic()
            if (message) continueResponse(newSwipe)
            else generateResponse(newSwipe.id)
        } else {
            const newSwipeId = swipeIdList[currentIndex + 1]
            if (newSwipeId) {
                triggerSelectionHaptic()
                Chats.db.update.activeSwipe(newSwipeId)
            }
        }
    }

    const isLastAltGreeting = isGreeting && currentIndex === swipeIdList.length - 1
    const isFirstSwipe = currentIndex === 0

    const disableSwipeLeft = isGenerating || isFirstSwipe
    const disableSwipeRight = isGenerating || isLastAltGreeting

    return (
        <View ref={ref} collapsable={false} style={styles.swipesItem}>
            <Animated.View style={[styles.swipesPill, stripAnimatedStyle]}>
                <IconButton
                    viewStyle={styles.swipeButton}
                    onPressIn={handleControlPressIn}
                    onPressOut={handleControlPressOut}
                    onPress={handleSwipeLeft}
                    disabled={disableSwipeLeft}
                    iconName="left"
                    iconSize={15}
                />

                {!isGreeting && (
                    <IconButton
                        onPressIn={handleControlPressIn}
                        onPressOut={handleControlPressOut}
                        onPress={() => setRegenSheetVisible(true)}
                        onLongPress={() => regenerateResponse(swipe, false)}
                        disabled={isGenerating}
                        viewStyle={styles.swipeButton}
                        iconName="retweet"
                        iconSize={15}
                    />
                )}

                <Text style={styles.swipeText}>
                    {currentIndex + 1} / {swipeIdList.length}
                </Text>

                {!isGreeting && (
                    <IconButton
                        onPressIn={handleControlPressIn}
                        onPressOut={handleControlPressOut}
                        onPress={() => continueResponse(swipe)}
                        disabled={isGenerating}
                        viewStyle={styles.swipeButton}
                        iconName="forward"
                        iconSize={15}
                    />
                )}

                <IconButton
                    viewStyle={styles.swipeButton}
                    onPressIn={handleControlPressIn}
                    onPressOut={handleControlPressOut}
                    onPress={() => handleSwipeRight('')}
                    onLongPress={() => handleSwipeRight(swipe.swipe ?? '')}
                    disabled={disableSwipeRight}
                    iconName="right"
                    iconSize={15}
                />
            </Animated.View>
            {!isGreeting && regenSheetVisible && (
                <RegenerateSheet
                    visible
                    onClose={() => setRegenSheetVisible(false)}
                    onConfirm={(instruction) => {
                        if (instruction) void regenerateResponse(swipe, false, instruction)
                        else void regenerateResponse(swipe)
                    }}
                />
            )}
        </View>
    )
}

export default ChatSwipes

const useStyles = () => {
    const { color, fontSize, spacing } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    return StyleSheet.create({
        swipesItem: {
            alignSelf: 'flex-start',
            marginTop: spacing.s,
            zIndex: 32,
        },

        swipesPill: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 2,
            paddingHorizontal: 4,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: withAlpha(color.neutral._200, 0.55),
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
        },

        swipeText: {
            color: color.text._300,
            fontSize: fontSize.s,
            fontVariant: ['tabular-nums'],
            paddingVertical: spacing.xs,
            paddingHorizontal: spacing.m,
        },

        swipeButton: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: spacing.s,
            paddingHorizontal: spacing.m,
        },
    })
}
