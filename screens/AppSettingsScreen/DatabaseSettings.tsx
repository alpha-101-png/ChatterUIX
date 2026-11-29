import { getDocumentAsync } from 'expo-document-picker'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Modal, View } from 'react-native'
import { Bar } from 'react-native-progress'

import ThemedButton from '@components/buttons/ThemedButton'
import ThemedSwitchRow from '@components/input/ThemedSwitchRow'
import SectionTitle from '@components/text/SectionTitle'
import TText from '@components/text/TText'
import Alert from '@components/views/Alert'
import {
    exportBackup,
    exportDatabase,
    restoreBackup,
    type BackupProgress,
} from '@lib/backup/actions'
import { Logger } from '@lib/state/Logger'
import { Theme } from '@lib/theme/ThemeManager'
import {
    cleanupOrphanedAvatarsAndVacuum,
    formatStorageSize,
    scanOrphanedAvatars,
} from '@lib/utils/storageCleanup'

const stageFallbacks: Record<Parameters<BackupProgress>[0], string> = {
    preparing: 'Preparing backup…',
    packing: 'Creating backup ZIP…',
    saving: 'Saving to Downloads…',
    extracting: 'Extracting backup…',
    validating: 'Checking backup…',
    restarting: 'Restarting to restore data…',
}

const DatabaseSettings = () => {
    const { t } = useTranslation()
    const { color } = Theme.useTheme()
    const [includeApiKeys, setIncludeApiKeys] = useState(false)
    const [cleanupBusy, setCleanupBusy] = useState(false)
    const [activity, setActivity] = useState<{
        stage: Parameters<BackupProgress>[0]
        progress?: number
    }>()

    const run = async (operation: (report: BackupProgress) => Promise<void>) => {
        setActivity({ stage: 'preparing' })
        try {
            await operation((stage, progress) => setActivity({ stage, progress }))
        } catch (error) {
            Alert.alert({
                title: t('settings.backup.failed', 'Backup or restore failed'),
                description: String(error instanceof Error ? error.message : error),
                buttons: [{ label: t('common.actions.close', 'Close') }],
            })
        } finally {
            setActivity(undefined)
        }
    }

    const pickRestore = async () => {
        const result = await getDocumentAsync({
            type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
            copyToCacheDirectory: true,
        })
        if (result.canceled || !result.assets[0]) return
        const assetUri = result.assets[0].uri
        Alert.alert({
            title: t('settings.backup.restore', 'Restore backup'),
            description: t(
                'settings.backup.replaceWarning',
                'This replaces your chats, characters, settings and media, then restarts the app. Model files remain on this device. Save a backup of your current data first.'
            ),
            buttons: [
                { label: t('common.actions.cancel', 'Cancel') },
                {
                    label: t('settings.backup.restore', 'Restore backup'),
                    type: 'warning',
                    onPress: () => run((report) => restoreBackup(assetUri, report)),
                },
            ],
        })
    }

    const handleStorageCleanup = async () => {
        if (activity || cleanupBusy) return
        setCleanupBusy(true)
        try {
            const scan = await scanOrphanedAvatars()
            const formattedSize = formatStorageSize(scan.totalBytes)
            setCleanupBusy(false)
            Alert.alert({
                title: t(
                    'settings.database.alert.storageCleanup.title',
                    'Storage Cleanup & Optimize'
                ),
                description:
                    scan.files.length > 0
                        ? t('settings.database.alert.storageCleanup.description', {
                              count: scan.files.length,
                              size: formattedSize,
                              defaultValue:
                                  'Found {{count}} orphaned avatar file(s) ({{size}}) from deleted characters.\n\nConfirm to delete these unreferenced image files and run SQLite VACUUM to compact the database.',
                          })
                        : t('settings.database.alert.storageCleanup.descriptionEmpty', {
                              size: formattedSize,
                              defaultValue:
                                  'Found 0 orphaned avatar files ({{size}}).\n\nConfirm to run SQLite VACUUM to compact and shrink the database.',
                          }),
                buttons: [
                    { label: t('common.actions.cancel', 'Cancel') },
                    {
                        label: t(
                            'settings.database.alert.storageCleanup.confirm',
                            'Clean & Optimize'
                        ),
                        type: scan.files.length > 0 ? 'warning' : 'default',
                        onPress: async () => {
                            setCleanupBusy(true)
                            try {
                                const result = await cleanupOrphanedAvatarsAndVacuum(scan.files)
                                const freed = formatStorageSize(result.totalBytesFreed)
                                Alert.alert({
                                    title: t(
                                        'settings.database.alert.storageCleanupDone.title',
                                        'Storage Cleanup Complete'
                                    ),
                                    description: t(
                                        'settings.database.alert.storageCleanupDone.description',
                                        {
                                            count: result.deletedCount,
                                            freed: freed,
                                            defaultValue:
                                                'Deleted {{count}} orphaned avatar file(s) and compacted the database.\n\nSpace freed: {{freed}}',
                                        }
                                    ),
                                    buttons: [{ label: t('common.actions.done', 'Done') }],
                                })
                            } catch (error) {
                                Logger.errorToast(
                                    t('settings.database.toast.storageCleanupFailed', {
                                        error:
                                            error instanceof Error ? error.message : String(error),
                                        defaultValue: 'Failed to clean storage: {{error}}',
                                    })
                                )
                            } finally {
                                setCleanupBusy(false)
                            }
                        },
                    },
                ],
            })
        } catch (error) {
            setCleanupBusy(false)
            Logger.errorToast(
                t('settings.database.toast.storageCleanupScanFailed', {
                    error: error instanceof Error ? error.message : String(error),
                    defaultValue: 'Failed to scan storage: {{error}}',
                })
            )
        }
    }

    const busy = !!activity || cleanupBusy

    return (
        <View style={{ rowGap: 8 }}>
            <SectionTitle>{t('settings.backup.title', 'Backup & restore')}</SectionTitle>
            <TText color="400">
                {t(
                    'settings.backup.description',
                    'Back up app data to a ZIP file. Models are excluded.'
                )}
            </TText>
            <ThemedSwitchRow
                label={t('settings.backup.includeKeys', 'Include API keys')}
                description={t(
                    'settings.backup.keyWarning',
                    'Backups are not encrypted. Anyone with the file can read its contents. Keys saved in connection API-key fields are excluded unless enabled; remove any secrets you manually embedded in templates or custom fields.'
                )}
                value={includeApiKeys}
                onChangeValue={setIncludeApiKeys}
            />
            <ThemedButton
                label={t('settings.backup.export', 'Save backup to Downloads')}
                disabled={busy}
                onPress={() =>
                    Alert.alert({
                        title: t('settings.backup.create', 'Create backup'),
                        description: t(
                            'settings.backup.createDescription',
                            'Creating a backup will export preferences, database files and media. This may take a while.'
                        ),
                        buttons: [
                            { label: t('common.actions.cancel', 'Cancel') },
                            {
                                label: t('common.actions.create', 'Create'),
                                onPress: () =>
                                    run(async (report) => {
                                        await exportBackup(includeApiKeys, report)
                                        Alert.alert({
                                            title: t('settings.backup.saved', 'Backup complete'),
                                            description: t(
                                                'settings.backup.savedDescription',
                                                'An app data backup was exported to your downloads'
                                            ),
                                            buttons: [{ label: t('common.actions.close', 'Close') }],
                                        })
                                    }),
                            },
                        ],
                    })
                }
            />
            <ThemedButton
                label={t('settings.backup.restore', 'Restore backup')}
                disabled={busy}
                onPress={pickRestore}
            />

            <SectionTitle>{t('settings.backup.databaseTitle', 'Database')}</SectionTitle>
            <ThemedButton
                label={t('settings.backup.exportDatabase', 'Export database')}
                level="muted"
                disabled={busy}
                onPress={() => run(exportDatabase)}
            />
            <ThemedButton
                label={t('settings.database.storageCleanupButton', 'Storage Cleanup & Optimize')}
                level="muted"
                disabled={busy}
                onPress={() => {
                    void handleStorageCleanup()
                }}
            />
            {cleanupBusy && (
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        columnGap: 8,
                        paddingTop: 4,
                    }}>
                    <ActivityIndicator size="small" color={color.primary._500} />
                    <TText color="400">
                        {t(
                            'settings.database.storageCleanup.working',
                            'Scanning & optimizing storage…'
                        )}
                    </TText>
                </View>
            )}

            <Modal visible={!!activity} transparent animationType="fade" onRequestClose={() => {}}>
                <View
                    style={{
                        flex: 1,
                        justifyContent: 'center',
                        paddingHorizontal: 24,
                        backgroundColor: color.neutral._100,
                    }}>
                    {activity && (
                        <View style={{ rowGap: 16 }}>
                            <TText size={24} style={{ textAlign: 'center' }}>
                                {t(
                                    `settings.backup.stage.${activity.stage}`,
                                    stageFallbacks[activity.stage]
                                )}
                            </TText>
                            <Bar
                                width={null}
                                height={14}
                                borderRadius={7}
                                borderWidth={0}
                                color={color.primary._500}
                                unfilledColor={color.neutral._300}
                                indeterminate={activity.progress === undefined}
                                progress={Math.max(0, Math.min(100, activity.progress ?? 0)) / 100}
                            />
                            {activity.progress !== undefined && (
                                <TText color="400" size={16} style={{ textAlign: 'center' }}>
                                    {`${Math.floor(Math.max(0, Math.min(100, activity.progress)))}%`}
                                </TText>
                            )}
                        </View>
                    )}
                    <TText color="400" style={{ marginTop: 16, textAlign: 'center' }}>
                        {t(
                            'settings.backup.keepOpen',
                            'Please keep the app open until this finishes.'
                        )}
                    </TText>
                </View>
            </Modal>
        </View>
    )
}

export default DatabaseSettings
