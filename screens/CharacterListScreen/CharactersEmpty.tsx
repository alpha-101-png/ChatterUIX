import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useTranslation } from 'react-i18next'
import { Text, View } from 'react-native'

import { Theme } from '@lib/theme/ThemeManager'

const CharactersEmpty = () => {
    const { t } = useTranslation()
    const { color, spacing, fontSize, iconSize } = Theme.useTheme()
    return (
        <View
            style={{
                paddingVertical: spacing.xl,
                paddingHorizontal: spacing.m,
                flex: 1,
                alignItems: 'center',
                marginTop: spacing.xl3,
            }}>
            <AntDesign name="team" color={color.text._700} size={iconSize.empty} />
            <Text
                style={{
                    color: color.text._700,
                    marginTop: spacing.xl,
                    fontStyle: 'italic',
                    fontSize: fontSize.l,
                }}>
                {t('character.list.emptyStates.noCharactersFound')}
            </Text>
        </View>
    )
}

export default CharactersEmpty
