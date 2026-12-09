import { AppSettings } from '@lib/constants/appSettings'
import { Logger } from '@lib/state/Logger'
import { mmkv } from '@lib/storage/MMKV'

const formatRequestBody = (requestBody: unknown): string => {
    if (typeof requestBody === 'string') {
        try {
            return JSON.stringify(JSON.parse(requestBody), null, 2)
        } catch {
            return requestBody
        }
    }
    return JSON.stringify(requestBody, null, 2)
}

/**
 * Logs the full serialized request body to console and the in-app log store
 * immediately before a remote completion fetch when Context Debugging is enabled.
 */
export const logRawRequestPayload = (endpoint: string, requestBody: unknown): void => {
    if (!mmkv?.getBoolean?.(AppSettings.PrintContext)) return

    const formatted = formatRequestBody(requestBody)
    const entry = `Raw Request Payload (${endpoint}):\n${formatted}`
    if (typeof Logger.info === 'function') {
        Logger.info(entry)
    } else {
        console.log(entry)
    }
}
