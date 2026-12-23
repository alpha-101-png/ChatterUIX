import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

import BottomSheet, {
    BottomSheetHeader,
    type BottomSheetRef,
    createBottomSheetRef,
} from '@components/views/BottomSheet'
import { useTranslation } from 'react-i18next'
import UserList from '@screens/UserManagerScreen/UserList'

type PersonaPickerState = {
    ref: BottomSheetRef
    open: () => void
    close: () => void
}

export const usePersonaPickerState = create<PersonaPickerState>()((_set, get) => ({
    ref: createBottomSheetRef(),
    open: () => {
        get().ref?.current?.open()
    },
    close: () => {
        get().ref?.current?.close()
    },
}))

const PersonaPickerSheet = () => {
    const { t } = useTranslation()
    const { ref, close } = usePersonaPickerState(
        useShallow((state) => ({
            ref: state.ref,
            close: state.close,
        }))
    )

    return (
        <BottomSheet
            sheetStyle={{ flex: 1, maxHeight: '78%' }}
            ref={ref}
            bodyContainerStyle={{ flex: 1, paddingHorizontal: 16, paddingVertical: 16, rowGap: 12 }}>
            <BottomSheetHeader title={t('users.switchPersona', 'Switch Persona')} />
            <UserList onSelectPersona={close} />
        </BottomSheet>
    )
}

export default PersonaPickerSheet
