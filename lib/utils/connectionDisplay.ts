import type { ModelDataType } from '@db/schema'
import type { APIConfiguration } from '@lib/engine/API/APIBuilder.types'
import type { Connection } from '@lib/engine/API/connectionStore'
import { getNestedValue } from '@lib/utils/Parsing'

const extractModelEntryName = (model: unknown, nameParser?: string): string | null => {
    if (typeof model === 'string') {
        const trimmed = model.trim()
        return trimmed.length > 0 ? trimmed : null
    }
    if (!model || typeof model !== 'object') return null

    if (nameParser) {
        const parsed = getNestedValue(model, nameParser)
        if (typeof parsed === 'string' && parsed.trim().length > 0) return parsed.trim()
    }

    const record = model as { id?: unknown; name?: unknown }
    if (typeof record.id === 'string' && record.id.trim().length > 0) return record.id.trim()
    if (typeof record.name === 'string' && record.name.trim().length > 0) return record.name.trim()
    return null
}

/**
 * Extracts a human-readable model name from a Remote API connection's `model` field.
 */
export const extractRemoteModelName = (model: unknown, nameParser?: string): string | null => {
    if (Array.isArray(model)) {
        const names = model
            .map((item) => extractModelEntryName(item, nameParser))
            .filter((item): item is string => item !== null)
        return names.length > 0 ? names.join(', ') : null
    }
    return extractModelEntryName(model, nameParser)
}

/**
 * Formats the active Remote connection preset and model name for display in status pills.
 */
export const getRemoteConnectionLabel = (
    activeConnection?: Connection,
    activeTemplate?: APIConfiguration
): string | null => {
    if (!activeConnection) return null
    const presetName = activeConnection.friendlyName?.trim() || activeConnection.configName?.trim()
    const modelName = extractRemoteModelName(
        activeConnection.model,
        activeTemplate?.model?.nameParser
    )
    if (presetName && modelName) return `${presetName} • ${modelName}`
    return presetName || modelName || null
}

const GENERIC_API_TYPE_PREFIXES = new Set([
    'chat completions',
    'chat completions (vision/audio)',
    'legacy text completions',
    'text completions',
])

const API_TYPE_PREFIX_REGEX =
    /^(?:chat completions(?:\s*\([^)]*\))?|(?:legacy\s+)?text completions)\s*•\s*/i

export const stripGenericApiTypePrefix = (label: string): string => {
    const trimmed = label.trim()
    const stripped = trimmed.replace(API_TYPE_PREFIX_REGEX, '').trim()
    return stripped.length > 0 ? stripped : trimmed
}

/**
 * Splits active Remote connection details into provider/profile metadata (line 1)
 * and the active model name (line 2) for two-line status pills.
 */
export const getRemoteConnectionParts = (
    activeConnection?: Connection,
    activeTemplate?: APIConfiguration
): { providerLabel: string | null; modelLabel: string | null } => {
    if (!activeConnection) return { providerLabel: null, modelLabel: null }
    const templateName = activeTemplate?.ui?.display?.name?.trim()
    const configName = activeConnection.configName?.trim()
    const friendlyName = activeConnection.friendlyName?.trim()
    const baseProvider = templateName || configName || null
    const isGenericApiType =
        !!baseProvider && GENERIC_API_TYPE_PREFIXES.has(baseProvider.toLowerCase())
    const rawProviderLabel =
        baseProvider && friendlyName && baseProvider !== friendlyName && !isGenericApiType
            ? `${baseProvider} • ${friendlyName}`
            : friendlyName || baseProvider || null
    const providerLabel = rawProviderLabel ? stripGenericApiTypePrefix(rawProviderLabel) : null
    const modelLabel = extractRemoteModelName(
        activeConnection.model,
        activeTemplate?.model?.nameParser
    )
    return { providerLabel, modelLabel }
}

/**
 * Extracts and cleans the filename (without directory paths) for a local GGUF model.
 */
export const cleanLocalModelFilename = (
    model?: Pick<ModelDataType, 'file' | 'file_path' | 'name'> | null
): string | null => {
    if (!model) return null
    const candidates = [model.file, model.file_path, model.name]
    for (const candidate of candidates) {
        const trimmed = candidate?.trim()
        if (!trimmed || trimmed === 'N/A') continue

        const withoutQuery = trimmed.split(/[?#]/)[0]
        const segments = withoutQuery.split(/[/\\]/).filter(Boolean)
        const lastSegment = segments.at(-1)?.trim()
        if (!lastSegment) continue

        try {
            const decoded = decodeURIComponent(lastSegment).trim()
            if (decoded) {
                const decodedSegments = decoded.split(/[/\\]/).filter(Boolean)
                const clean = decodedSegments.at(-1)?.trim()
                if (clean) return clean
            }
        } catch {
            return lastSegment
        }
        return lastSegment
    }
    return null
}
