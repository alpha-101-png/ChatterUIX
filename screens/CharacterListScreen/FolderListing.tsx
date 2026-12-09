import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import ContextMenu from '@components/views/ContextMenu'
import { useSpringPress } from '@lib/animations/useSpringPress'
import { AnimatedPressable } from '@lib/components/AnimatedComponents'
import { getSurfaceHairlineColor, withAlpha } from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'

export type FolderListingItem = {
    id: number
    name: string
    memberCount: number
    isPinned?: boolean
}

type FolderListingProps = {
    folder: FolderListingItem
    onPress: (folder: FolderListingItem) => void
    onTogglePin?: (folder: FolderListingItem) => void
    onRename?: (folder: FolderListingItem) => void
    onDelete?: (folder: FolderListingItem) => void
    menuDisabled?: boolean
}

const FolderListing: React.FC<FolderListingProps> = ({
    folder,
    onPress,
    onTogglePin,
    onRename,
    onDelete,
    menuDisabled = false,
}) => {
    const { t } = useTranslation()
    const { color } = Theme.useTheme()
    const styles = useStyles()
    const springPress = useSpringPress()
    const isCustomFolder = folder.id !== -1

    const rowContent = (
        <>
            <View style={styles.iconContainer}>
                <AntDesign name="folder" size={20} style={styles.icon} />
            </View>
            <View style={styles.labelContainer}>
                <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1}>
                        {folder.name}
                    </Text>
                    {isCustomFolder && folder.isPinned && (
                        <AntDesign name="pushpin" size={13} color={color.primary._500} />
                    )}
                </View>
                <Text style={styles.count}>{folder.memberCount}</Text>
            </View>
            <AntDesign name="right" size={13} style={styles.chevron} />
        </>
    )

    if (!isCustomFolder) {
        return (
            <AnimatedPressable
                onPressIn={springPress.onPressIn}
                onPressOut={springPress.onPressOut}
                onPress={() => onPress(folder)}
                style={[styles.container, springPress.animatedStyle]}>
                {rowContent}
            </AnimatedPressable>
        )
    }

    return (
        <ContextMenu disabled={menuDisabled} placement="center">
            <ContextMenu.Trigger
                onPress={() => onPress(folder)}
                onPressIn={springPress.onPressIn}
                onPressOut={springPress.onPressOut}
                longPress
                delayLongPress={300}>
                <Animated.View
                    pointerEvents="none"
                    style={[styles.container, springPress.animatedStyle]}>
                    {rowContent}
                </Animated.View>
            </ContextMenu.Trigger>
            <ContextMenu.Body>
                <ContextMenu.Button
                    label={
                        folder.isPinned
                            ? t('character.folders.actions.unpin', 'Unpin')
                            : t('character.folders.actions.pin', 'Pin')
                    }
                    icon="pushpin"
                    closeOnPress={false}
                    onPress={(close) => {
                        close()
                        onTogglePin?.(folder)
                    }}
                />
                <ContextMenu.Button
                    label={t('character.folders.actions.rename', 'Rename')}
                    icon="edit"
                    closeOnPress={false}
                    onPress={(close) => {
                        close()
                        onRename?.(folder)
                    }}
                />
                <ContextMenu.Button
                    label={t('character.folders.actions.delete', 'Delete')}
                    icon="delete"
                    variant="warning"
                    closeOnPress={false}
                    onPress={(close) => {
                        close()
                        onDelete?.(folder)
                    }}
                />
            </ContextMenu.Body>
        </ContextMenu>
    )
}

export default FolderListing

const useStyles = () => {
    const { color, spacing, borderRadius, fontSize } = Theme.useTheme()
    const hairlineColor = getSurfaceHairlineColor(color)
    return StyleSheet.create({
        container: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: color.neutral._200,
            borderRadius: borderRadius.l,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
            paddingVertical: spacing.l,
            paddingHorizontal: spacing.l,
            columnGap: spacing.l,
        },
        iconContainer: {
            width: 42,
            height: 42,
            borderRadius: borderRadius.l,
            backgroundColor: withAlpha(color.primary._500, 0.14),
            alignItems: 'center',
            justifyContent: 'center',
        },
        icon: {
            color: color.primary._500,
        },
        labelContainer: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.m,
        },
        nameRow: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.sm,
        },
        name: {
            flexShrink: 1,
            fontSize: fontSize.l,
            fontWeight: '600',
            color: color.text._100,
        },
        count: {
            fontSize: fontSize.s,
            color: color.text._400,
        },
        chevron: {
            color: color.text._400,
        },
    })
}
