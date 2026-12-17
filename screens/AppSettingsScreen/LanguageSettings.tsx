import { useTranslation } from 'react-i18next'

import SelectionSheet from '@components/input/SelectionSheet'
import SettingsLink from '@components/settings/SettingsLink'
import { useBottomSheetRef } from '@components/views/BottomSheet'
import { supportedLanguages, useLanguageStore } from '@i18n/i18n'

const LanguageSettings = ({ grouped = false }: { grouped?: boolean }) => {
    const { i18n, t } = useTranslation()
    const { language, setLanguage } = useLanguageStore()
    const ref = useBottomSheetRef()
    return (
        <>
            <SettingsLink
                grouped={grouped}
                icon="global"
                title={t('settings.language.title')}
                description={t('settings.language.description', 'App display language')}
                onPress={() => ref.current?.open()}
            />
            <SelectionSheet
                ref={ref}
                items={supportedLanguages}
                keyExtractor={(item) => item.id}
                labelExtractor={(item) => item.label}
                selectedKey={language}
                title={t('settings.language.title')}
                onSelect={async (item) => {
                    await i18n.changeLanguage(item.id)
                    setLanguage(item.id)
                }}
            />
        </>
    )
}
export default LanguageSettings
