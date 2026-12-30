import { FileUtils } from '@lib/utils/File'

import {
    getActiveLorebookIds,
    useActiveLorebooks,
    useHasOpenChat,
} from './active'
import {
    useAttachedLorebookIds,
    useCharacterLorebooksStore,
    useLorebookAssignedCharacterIds,
    useLorebookUsageCount,
} from './attachments'
import { db as dbInternal, type LorebookWithEntryCount } from './db'
import { lorebookImportSchema } from './schema'
import { Logger } from '../Logger'

export type { LorebookWithEntryCount }
export { getActiveLorebookIds, useActiveLorebooks, useHasOpenChat } from './active'
export {
    getAssignedCharacterIds,
    getLorebookUsageCounts,
    normalizeLorebookIds,
    parseNumericLorebookIds,
    useAttachedLorebookIds,
    useCharacterLorebooksStore,
    useLorebookAssignedCharacterIds,
    useLorebookUsageCount,
} from './attachments'

export namespace Lorebooks {
    export const db = dbInternal
    export const useAttachmentsStore = useCharacterLorebooksStore
    export const useAttachedIds = useAttachedLorebookIds
    export const useUsageCount = useLorebookUsageCount
    export const useAssignedCharacterIds = useLorebookAssignedCharacterIds
    export const useActive = useActiveLorebooks
    export const useChatOpen = useHasOpenChat
    export const getActiveIds = getActiveLorebookIds

    export const importFromJSON = async () => {
        try {
            const file = await FileUtils.pickJSON()
            if (!file.success) return
            const lorebook = lorebookImportSchema.safeParse(file.data)
            if (lorebook.error) {
                Logger.error(lorebook.error.errors.map((item) => item.message).join('\n'))
                throw new Error('Incorrect Lorebook Schema')
            }
            await Lorebooks.db.mutate.importFromJSON(lorebook.data)
            Logger.info('Lorebook Imported')
        } catch (e) {
            Logger.errorToast('Failed to import Lorebook', e)
        }
    }

    export const exportToJSON = async (id: number) => {
        try {
            const lorebook = await db.query.lorebookWithEntries(id)
            if (!lorebook) return

            await FileUtils.saveStringToDownload(
                JSON.stringify(lorebook),
                lorebook.name + '.json',
                'utf8'
            )
            Logger.infoToast('Lorebook Exported')
        } catch (e) {
            Logger.errorToast('Failed to export Lorebook', e)
        }
    }
}
