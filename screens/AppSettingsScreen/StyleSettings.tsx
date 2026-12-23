import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useMMKVBoolean } from 'react-native-mmkv'
import { useShallow } from 'zustand/react/shallow'

import ThemedButton from '@components/buttons/ThemedButton'
import ThemedSlider from '@components/input/ThemedSlider'
import ThemedSwitchRow from '@components/input/ThemedSwitchRow'
import TText from '@components/text/TText'
import Alert from '@components/views/Alert'
import { AppSettings, AppSettingsDefault } from '@lib/constants/appSettings'
import {
    AVATAR_BLUR_MAX,
    AVATAR_BLUR_MIN,
    AVATAR_DIM_MAX,
    AVATAR_DIM_MIN,
    clampAvatarBlur,
    clampAvatarDim,
    useBackgroundStore,
} from '@lib/state/BackgroundImage'
import { Theme } from '@lib/theme/ThemeManager'

const StyleSettings = () => {
    const { t } = useTranslation()
    const { color } = Theme.useTheme()
    const [useCharacterAvatar, setUseCharacterAvatar] = useMMKVBoolean(
        AppSettings.CharacterAvatarBackground
    )
    const avatarBgEnabled =
        useCharacterAvatar ?? AppSettingsDefault[AppSettings.CharacterAvatarBackground]

    const {
        chatBackground,
        avatarBlur,
        avatarDim,
        setAvatarBlur,
        setAvatarDim,
        importBackground,
        deleteBackground,
    } = useBackgroundStore(
        useShallow((state) => ({
            chatBackground: state.image,
            avatarBlur: clampAvatarBlur(state.avatarBlur),
            avatarDim: clampAvatarDim(state.avatarDim),
            setAvatarBlur: state.setAvatarBlur,
            setAvatarDim: state.setAvatarDim,
            importBackground: state.importImage,
            deleteBackground: state.removeImage,
        }))
    )

    return (
        <View style={{ rowGap: 12 }}>
            <ThemedSwitchRow
                label={t('settings.appearance.useCharacterAvatarBackground')}
                description={t('settings.appearance.useCharacterAvatarBackgroundDescription')}
                value={avatarBgEnabled}
                onChangeValue={setUseCharacterAvatar}
            />
            <View
                style={[styles.sliderGroup, { opacity: avatarBgEnabled ? 1 : 0.45 }]}
                pointerEvents={avatarBgEnabled ? 'auto' : 'none'}>
                <View style={styles.sliderBlock}>
                    <View style={styles.sliderHeader}>
                        <TText style={{ color: avatarBgEnabled ? color.text._100 : color.text._500 }}>
                            {t('settings.appearance.avatarBlur')}
                        </TText>
                        <TText
                            style={[
                                styles.readout,
                                { color: avatarBgEnabled ? color.text._300 : color.text._500 },
                            ]}>
                            {avatarBlur}
                        </TText>
                    </View>
                    <ThemedSlider
                        value={avatarBlur}
                        onValueChange={setAvatarBlur}
                        onLiveValueChange={setAvatarBlur}
                        min={AVATAR_BLUR_MIN}
                        max={AVATAR_BLUR_MAX}
                        step={1}
                        precision={0}
                        disabled={!avatarBgEnabled}
                    />
                </View>
                <View style={styles.sliderBlock}>
                    <View style={styles.sliderHeader}>
                        <TText style={{ color: avatarBgEnabled ? color.text._100 : color.text._500 }}>
                            {t('settings.appearance.avatarDim')}
                        </TText>
                        <TText
                            style={[
                                styles.readout,
                                { color: avatarBgEnabled ? color.text._300 : color.text._500 },
                            ]}>
                            {`${avatarDim}%`}
                        </TText>
                    </View>
                    <ThemedSlider
                        value={avatarDim}
                        onValueChange={setAvatarDim}
                        onLiveValueChange={setAvatarDim}
                        min={AVATAR_DIM_MIN}
                        max={AVATAR_DIM_MAX}
                        step={1}
                        precision={0}
                        disabled={!avatarBgEnabled}
                    />
                </View>
            </View>
            <View style={{ rowGap: 8 }}>
                <ThemedButton
                    label={
                        chatBackground
                            ? t('settings.style.replaceBackground')
                            : t('settings.style.importBackground')
                    }
                    variant="secondary"
                    onPress={importBackground}
                />
                {chatBackground && (
                    <ThemedButton
                        label={t('settings.style.deleteBackground')}
                        variant="secondary"
                        onPress={() =>
                            Alert.alert({
                                title: t('settings.style.alert.deleteBackground.title'),
                                description: t('settings.style.alert.deleteBackground.description'),
                                buttons: [
                                    { label: t('common.actions.cancel') },
                                    {
                                        label: t('settings.style.alert.deleteBackground.confirm'),
                                        type: 'warning',
                                        onPress: deleteBackground,
                                    },
                                ],
                            })
                        }
                        level="error"
                    />
                )}
            </View>
        </View>
    )
}

export default StyleSettings

const styles = StyleSheet.create({
    sliderGroup: {
        rowGap: 12,
    },
    sliderBlock: {
        rowGap: 4,
    },
    sliderHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    readout: {
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
})
