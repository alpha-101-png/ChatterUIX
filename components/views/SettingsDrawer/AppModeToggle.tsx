import { useTranslation } from 'react-i18next'

import HorizontalSelector from '@components/input/HorizontalSelector'
import { type AppMode, useAppMode } from '@lib/state/AppMode'
import { triggerSelectionHaptic } from '@lib/utils/haptics'

const AppModeToggle = () => {
    const { t } = useTranslation()
    const { appMode, setAppMode } = useAppMode()

    return (
        <HorizontalSelector<AppMode>
            viewStyle={{ paddingBottom: 10, paddingHorizontal: 12 }}
            values={[
                {
                    value: 'local',
                    label: t('appMode.options.local'),
                    icon: { family: 'antdesign', name: 'mobile' },
                },
                {
                    value: 'remote',
                    label: t('appMode.options.remote'),
                    icon: { family: 'antdesign', name: 'cloud' },
                },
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
