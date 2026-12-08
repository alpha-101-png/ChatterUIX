import { useTranslation } from 'react-i18next'
import { Platform } from 'react-native'

import HorizontalSelector from '@components/input/HorizontalSelector'
import { type AppMode, useAppMode } from '@lib/state/AppMode'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const AppModeToggle = () => {
    const { t } = useTranslation()
    const { appMode, setAppMode } = useAppMode()

    return (
        <HorizontalSelector<AppMode>
            viewStyle={{ paddingBottom: 8, paddingHorizontal: 8, marginHorizontal: 4 }}
            values={[
                {
                    value: 'local',
                    label: t('appMode.options.local'),
                    icon: Platform.OS === 'android' ? 'phone-android' : 'phone-iphone',
                },
                { value: 'remote', label: t('appMode.options.remote'), icon: 'cloud' },
            ]}
            selected={appMode}
            onPress={(mode) => {
                if (mode !== appMode) {
                    triggerSelectionHaptic()
                }
                setAppMode(mode)
            }}
        />
    )
}

export default AppModeToggle
