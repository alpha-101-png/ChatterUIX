import { View } from 'react-native'

import DownloadNotice from '@components/downloads/DownloadNotice'
import Drawer from '@components/views/Drawer'
import { NoticeStack } from '@components/views/Notice'
import OperationNotices from '@components/views/OperationNotices'

import SettingsDrawer from '../../components/views/SettingsDrawer'
import CharacterList from './CharacterList'

const CharacterListScreen = () => {
    return (
        <Drawer.Gesture
            config={[
                { drawerID: Drawer.ID.SETTINGS, openDirection: 'right', closeDirection: 'left' },
            ]}>
            <View
                style={{
                    flex: 1,
                    flexDirection: 'row',
                }}>
                <View style={{ flex: 1 }}>
                    <CharacterList />
                    <NoticeStack>
                        <OperationNotices />
                        <DownloadNotice />
                    </NoticeStack>
                </View>
                <SettingsDrawer />
            </View>
        </Drawer.Gesture>
    )
}

export default CharacterListScreen
