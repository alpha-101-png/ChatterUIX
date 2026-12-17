import AntDesign from '@react-native-vector-icons/ant-design/static'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { SafeAreaView } from 'react-native-safe-area-context'

import DropdownSheet from '@components/input/DropdownSheet'
import HorizontalSelector from '@components/input/HorizontalSelector'
import ThemedCheckbox from '@components/input/ThemedCheckbox'
import ThemedSlider from '@components/input/ThemedSlider'
import ThemedTextInput from '@components/input/ThemedTextInput'
import Alert from '@components/views/Alert'
import { useBottomSheetRef } from '@components/views/BottomSheet'
import ContextMenu from '@components/views/ContextMenu'
import ContextUsage from '@components/views/ContextUsage'
import HeaderButton from '@components/views/HeaderButton'
import HeaderTitle from '@components/views/HeaderTitle'
import InputSheet from '@components/views/InputSheet'
import {
    defaultSamplerConfig,
    isSamplerEnabled,
    SamplerConfigData,
    SamplerID,
    Samplers,
} from '@lib/constants/SamplerData'
import { APISampler } from '@lib/engine/API/APIBuilder.types'
import { localSamplerData } from '@lib/engine/LocalInference'
import { useActiveConnection } from '@lib/hooks/ActiveConnection'
import { useAppMode } from '@lib/state/AppMode'
import { Logger } from '@lib/state/Logger'
import { useSamplers } from '@lib/state/samplerStore'
import {
    getCardCatchlightStyle,
    getSurfaceHairlineColor,
    isLightTheme,
    withAlpha,
} from '@lib/theme/contrast'
import { Theme } from '@lib/theme/ThemeManager'
import { saveStringToDownload } from '@lib/utils/File'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

import SamplerRow from './SamplerRow'

const SamplerManagerScreen = () => {
    const { t } = useTranslation()
    const styles = useStyles()
    const { color } = Theme.useTheme()
    const lightTheme = isLightTheme(color)
    const { appMode } = useAppMode()
    const newSamplerInputRef = useBottomSheetRef()

    const {
        addSamplerConfig,
        deleteSamplerConfig,
        changeConfig,
        updateCurrentConfig,
        currentConfigId,
        currentConfig,
        configList,
    } = useSamplers()

    const { activeTemplate } = useActiveConnection()

    const getSamplerList = (): APISampler[] => {
        if (appMode === 'local') return localSamplerData
        return activeTemplate?.request.samplerFields ?? []
    }

    const handleExportSampler = () => {
        saveStringToDownload(
            JSON.stringify(currentConfig.data),
            `${currentConfig.name}.json`,
            'utf8'
        ).then(() => {
            Logger.infoToast(t('sampler.toast.exportok'))
        })
    }

    const handleResetSampler = () => {
        Alert.alert({
            title: t('sampler.reset.title'),
            description: t('sampler.reset.description', { name: currentConfig.name }),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('common.actions.reset'),
                    type: 'warning',
                    onPress: () => {
                        triggerSelectionHaptic()
                        updateCurrentConfig({
                            ...currentConfig,
                            data: { ...defaultSamplerConfig },
                        })
                        Logger.infoToast(t('sampler.reset.toast', { name: currentConfig.name }))
                    },
                },
            ],
        })
    }

    const handleDeleteSampler = () => {
        if (configList.length === 1) {
            Logger.errorToast(t('sampler.toast.lastconfig'))
            return false
        }

        Alert.alert({
            title: t('sampler.alert.delete.title'),
            description: t('sampler.alert.delete.description', { name: currentConfig.name }),
            buttons: [
                { label: t('common.actions.cancel') },
                {
                    label: t('sampler.alert.delete.title'),
                    onPress: async () => {
                        try {
                            await deleteSamplerConfig(currentConfigId)
                        } catch (error) {
                            Logger.errorToast(t('sampler.alert.delete.title'), error)
                        }
                    },
                    type: 'warning',
                },
            ],
        })
        return true
    }

    const samplerList = getSamplerList()

    const handleUpdateSamplerValue = <K extends keyof SamplerConfigData>(
        samplerID: K,
        value: SamplerConfigData[K]
    ) => {
        updateCurrentConfig({
            ...currentConfig,
            data: {
                ...currentConfig.data,
                [samplerID]: value,
            },
        })
    }

    const handleToggleSampler = (samplerID: SamplerID, enabled: boolean) => {
        updateCurrentConfig({
            ...currentConfig,
            data: {
                ...currentConfig.data,
                enabledSamplers: {
                    ...currentConfig.data.enabledSamplers,
                    [samplerID]: enabled,
                },
            },
        })
    }

    const headerRight = () => (
        <ContextMenu placement="bottom">
            <ContextMenu.Trigger icon="setting" iconSize={24} />
            <ContextMenu.Body>
                <ContextMenu.Button
                    label={t('sampler.create')}
                    icon="file-add"
                    onPress={() => {
                        newSamplerInputRef.current?.open()
                    }}
                />
                <ContextMenu.Button
                    label={t('sampler.export')}
                    icon="download"
                    onPress={() => {
                        handleExportSampler()
                    }}
                />
                <ContextMenu.Button
                    label={t('sampler.delete')}
                    icon="delete"
                    closeOnPress={false}
                    onPress={(close) => {
                        if (handleDeleteSampler()) close()
                    }}
                    variant="warning"
                />
            </ContextMenu.Body>
        </ContextMenu>
    )

    return (
        <SafeAreaView edges={['bottom']} style={{ flex: 1 }} key={currentConfig.id}>
            <InputSheet
                title={t('sampler.new')}
                ref={newSamplerInputRef}
                onConfirm={(text: string) => {
                    if (text === '') {
                        Logger.errorToast(t('sampler.toast.emptyname'))
                        return
                    }

                    for (const item of configList)
                        if (item.name === text) {
                            Logger.errorToast(t('sampler.toast.exists'))
                            return
                        }
                    addSamplerConfig({ name: text, data: currentConfig.data })
                }}
            />

            <HeaderTitle title={t('sampler.title')} />
            <HeaderButton headerRight={headerRight} />

            <View style={styles.presetBar}>
                <DropdownSheet
                    keyExtractor={(item) => item.id}
                    containerStyle={styles.presetDropdown}
                    style={[
                        styles.presetTrigger,
                        {
                            backgroundColor: withAlpha(
                                color.neutral._300,
                                lightTheme ? 0.72 : 0.65
                            ),
                        },
                    ]}
                    selected={currentConfig}
                    data={configList}
                    onChangeValue={(item) => {
                        if (item.id === currentConfig.id) return
                        triggerSelectionHaptic()
                        changeConfig(item.id)
                    }}
                    labelExtractor={(item) => item.name}
                />
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.actions.save')}
                    onPress={() => {
                        triggerSelectionHaptic()
                        newSamplerInputRef.current?.open()
                    }}
                    style={({ pressed }) => [
                        styles.presetActionButton,
                        {
                            backgroundColor: withAlpha(
                                color.primary._500,
                                lightTheme ? 0.14 : 0.22
                            ),
                            borderColor: withAlpha(color.primary._500, 0.38),
                            opacity: pressed ? 0.7 : 1,
                        },
                    ]}>
                    <AntDesign
                        name="save"
                        size={15}
                        color={color.primary._700 ?? color.primary._500}
                    />
                    <Text
                        style={[
                            styles.presetActionText,
                            { color: color.primary._700 ?? color.primary._500 },
                        ]}>
                        {t('common.actions.save')}
                    </Text>
                </Pressable>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.actions.reset')}
                    onPress={() => {
                        triggerSelectionHaptic()
                        handleResetSampler()
                    }}
                    style={({ pressed }) => [
                        styles.presetActionButton,
                        {
                            backgroundColor: withAlpha(
                                color.neutral._300,
                                lightTheme ? 0.72 : 0.65
                            ),
                            borderColor: getSurfaceHairlineColor(color),
                            opacity: pressed ? 0.7 : 1,
                        },
                    ]}>
                    <AntDesign name="reload" size={14} color={color.text._200} />
                    <Text style={[styles.presetActionText, { color: color.text._200 }]}>
                        {t('common.actions.reset')}
                    </Text>
                </Pressable>
            </View>

            {samplerList.length !== 0 && currentConfig && (
                <KeyboardAwareScrollView contentContainerStyle={styles.scrollContainer}>
                    {samplerList.some((item) => item.samplerID === SamplerID.GENERATED_LENGTH) && (
                        <View style={styles.contextCard}>
                            <ContextUsage
                                generatedLength={currentConfig.data[SamplerID.GENERATED_LENGTH]}
                            />
                        </View>
                    )}
                    {samplerList.map((item) => {
                        const samplerItem = Samplers?.[item.samplerID]
                        if (!samplerItem)
                            return (
                                <Text key={item.samplerID} style={styles.unsupported}>
                                    {t('sampler.notSupported', { id: item.samplerID })}
                                </Text>
                            )
                        const isEnabled = isSamplerEnabled(currentConfig.data, item.samplerID)
                        const label = t(`sampler.fields.${samplerItem.internalID}.label`, {
                            defaultValue: samplerItem.friendlyName,
                        })
                        const description = t(
                            `sampler.fields.${samplerItem.internalID}.description`,
                            {
                                defaultValue: '',
                            }
                        )
                        switch (samplerItem.inputType) {
                            case 'slider':
                                return (
                                    (samplerItem.values.type === 'float' ||
                                        samplerItem.values.type === 'integer') && (
                                        <SamplerRow
                                            key={item.samplerID}
                                            samplerID={item.samplerID}
                                            label={label}
                                            description={description}
                                            enabled={isEnabled}
                                            onToggleEnabled={(nextEnabled) =>
                                                handleToggleSampler(item.samplerID, nextEnabled)
                                            }>
                                            <ThemedSlider
                                                value={
                                                    currentConfig.data[
                                                        samplerItem.internalID
                                                    ] as number
                                                }
                                                onValueChange={(value) =>
                                                    handleUpdateSamplerValue(
                                                        samplerItem.internalID,
                                                        value
                                                    )
                                                }
                                                min={samplerItem.values.min}
                                                max={samplerItem.values.max}
                                                step={samplerItem.values.step}
                                                precision={samplerItem.values.precision ?? 2}
                                                disabled={!isEnabled}
                                            />
                                        </SamplerRow>
                                    )
                                )
                            case 'checkbox':
                                return (
                                    <SamplerRow
                                        key={item.samplerID}
                                        samplerID={item.samplerID}
                                        label={label}
                                        description={description}
                                        enabled={isEnabled}
                                        onToggleEnabled={(nextEnabled) =>
                                            handleToggleSampler(item.samplerID, nextEnabled)
                                        }
                                        headerContent={
                                            <ThemedCheckbox
                                                value={
                                                    currentConfig.data[item.samplerID] as boolean
                                                }
                                                disabled={!isEnabled}
                                                accessibilityLabel={label}
                                                onChangeValue={(b) =>
                                                    handleUpdateSamplerValue(
                                                        samplerItem.internalID,
                                                        b
                                                    )
                                                }
                                                label={label}
                                            />
                                        }
                                    />
                                )
                            case 'textinput':
                                return (
                                    <SamplerRow
                                        key={item.samplerID}
                                        samplerID={item.samplerID}
                                        label={label}
                                        description={description}
                                        enabled={isEnabled}
                                        onToggleEnabled={(nextEnabled) =>
                                            handleToggleSampler(item.samplerID, nextEnabled)
                                        }>
                                        <ThemedTextInput
                                            editable={isEnabled}
                                            value={currentConfig.data[item.samplerID] as string}
                                            onChangeText={(text) =>
                                                handleUpdateSamplerValue(item.samplerID, text)
                                            }
                                        />
                                    </SamplerRow>
                                )
                            case 'selector':
                                return (
                                    <SamplerRow
                                        key={item.samplerID}
                                        samplerID={item.samplerID}
                                        label={label}
                                        description={description}
                                        enabled={isEnabled}
                                        onToggleEnabled={(nextEnabled) =>
                                            handleToggleSampler(item.samplerID, nextEnabled)
                                        }>
                                        <HorizontalSelector
                                            disabled={!isEnabled}
                                            values={samplerItem.values.values.map((option) => ({
                                                label:
                                                    option.charAt(0).toUpperCase() +
                                                    option.slice(1),
                                                value: option,
                                            }))}
                                            selected={currentConfig.data[item.samplerID]}
                                            onPress={(text) =>
                                                handleUpdateSamplerValue(item.samplerID, text)
                                            }
                                        />
                                    </SamplerRow>
                                )
                            //case 'custom':
                            default:
                                return (
                                    <Text key={item.samplerID} style={styles.warningText}>
                                        {t('sampler.invalid')}
                                    </Text>
                                )
                        }
                    })}
                </KeyboardAwareScrollView>
            )}
            {samplerList.length === 0 && (
                <View
                    style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        rowGap: 12,
                    }}>
                    <Text style={styles.noSamplersText}>{t('sampler.empty')}</Text>
                    {appMode === 'remote' && (
                        <Text style={styles.noSamplersText}>{t('sampler.noSamplers')}</Text>
                    )}
                </View>
            )}
        </SafeAreaView>
    )
}

export default SamplerManagerScreen

const useStyles = () => {
    const { color, fontSize, spacing } = Theme.useTheme()
    const catchlight = getCardCatchlightStyle(color)
    const cardBackground = color.neutral._200 ?? color.neutral._300
    return StyleSheet.create({
        presetBar: {
            marginHorizontal: spacing.xl,
            marginTop: spacing.m,
            marginBottom: spacing.s,
            padding: spacing.m,
            borderRadius: 14,
            backgroundColor: cardBackground,
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: spacing.m,
            ...catchlight,
        },

        presetDropdown: {
            flex: 1,
            minWidth: 0,
        },

        presetTrigger: {
            borderRadius: 10,
            paddingHorizontal: spacing.l,
            paddingVertical: 9,
        },

        presetActionButton: {
            flexDirection: 'row',
            alignItems: 'center',
            columnGap: 5,
            borderRadius: 10,
            borderWidth: StyleSheet.hairlineWidth,
            paddingHorizontal: 10,
            paddingVertical: 9,
        },

        presetActionText: {
            fontSize: fontSize.s,
            fontWeight: '600',
        },

        contextCard: {
            backgroundColor: cardBackground,
            borderRadius: 14,
            padding: spacing.s,
            ...catchlight,
        },

        scrollContainer: {
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.m,
            paddingBottom: spacing.xl2,
            rowGap: spacing.l,
        },

        dropdownContainer: {
            marginHorizontal: spacing.xl,
        },

        button: {
            padding: spacing.s,
            borderRadius: spacing.s,
            marginLeft: spacing.m,
        },

        warningText: {
            color: color.text._100,
            backgroundColor: color.error._500,
            padding: spacing.m,
            margin: spacing.xl,
            borderRadius: spacing.m,
        },

        unsupported: {
            color: color.text._400,
            textAlign: 'center',
            paddingVertical: spacing.m,
            marginVertical: spacing.m,
            borderRadius: spacing.m,
            backgroundColor: color.neutral._300,
        },

        noSamplersText: {
            color: color.text._400,
        },
    })
}
