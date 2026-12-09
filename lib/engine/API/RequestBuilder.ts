import merge from 'lodash.merge'

import {
    isSamplerEnabled,
    SamplerConfigData,
    SamplerID,
    Samplers,
} from '@lib/constants/SamplerData'
import { splitReasoning } from '@lib/engine/reasoning/parser'
import { InstructType } from '@lib/state/Instructs'
import { getNestedValue } from '@lib/utils/Parsing'

import { APIConfiguration, APISampler, APIValues } from './APIBuilder.types'
import { Message } from './ContextBuilder'

export interface RequestBuilderParams {
    apiConfig: APIConfiguration
    apiValues: APIValues
    samplers: SamplerConfigData
    instruct: InstructType
    stopSequence: string[]
    prompt: string | Message[]
    isTitleGeneration?: boolean
}

type SamplerFieldValue = string | number | boolean | object

type SamplerField = {
    [x: string]: SamplerFieldValue
}

const RAW_EOS_STOP_STRINGS = new Set([
    '</s>',
    '<|end|>',
    '<|eot_id|>',
    '<|end_of_text|>',
    '<|im_end|>',
    '<|EOT|>',
    '<|END_OF_TURN_TOKEN|>',
    '<|end_of_turn|>',
    '<|endoftext|>',
    '<end_of_turn>',
    '<eos>',
    '<｜end▁of▁sentence｜>',
])

const LOCAL_STOP_TOKEN_PATTERNS = [
    /^<\|[^|\n]+\|>$/,
    /^<\/?(?:s|eos|bos)>$/i,
    /^<(?:start_of_turn|end_of_turn)>$/i,
    /^<｜[^｜\n]+｜>$/,
    /^\[\/?INST\]$/,
    /^<<\/?SYS>>$/,
    /^###\s*(?:Instruction|Response|Human|Assistant):?\s*$/i,
]

const OPENAI_CHAT_STOP_LIMIT = 4

const isOpenAIChatCompletions = (config: APIConfiguration): boolean =>
    config.payload.type === 'openai' && config.request.completionType.type === 'chatCompletions'

const isLocalInstructOrEosStop = (stop: string, instructStops: Set<string>): boolean => {
    const trimmed = stop.trim()
    if (!trimmed) return true
    if (RAW_EOS_STOP_STRINGS.has(trimmed) || instructStops.has(trimmed)) return true
    return LOCAL_STOP_TOKEN_PATTERNS.some((pattern) => pattern.test(trimmed))
}

const prepareStopSequences = (
    apiConfig: APIConfiguration,
    instruct: InstructType | undefined,
    stopSequence: string[]
): string[] => {
    const nonEmpty = stopSequence.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0
    )
    const limit = apiConfig.request.stopSequenceLimit

    if (isOpenAIChatCompletions(apiConfig)) {
        const instructStops = new Set(
            (instruct?.stop_sequence ?? '')
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean)
        )
        const filtered = Array.from(
            new Set(nonEmpty.filter((item) => !isLocalInstructOrEosStop(item, instructStops)))
        )
        const effectiveLimit =
            limit === undefined
                ? OPENAI_CHAT_STOP_LIMIT
                : Math.max(0, Math.min(limit, OPENAI_CHAT_STOP_LIMIT))
        return filtered.slice(0, effectiveLimit)
    }

    const deduped = Array.from(new Set(nonEmpty))
    return limit === undefined ? deduped : deduped.slice(0, Math.max(0, limit))
}

const findStandaloneAsterisks = (line: string): number[] => {
    const indices: number[] = []
    let i = 0
    while (i < line.length) {
        if (line[i] === '*') {
            let end = i + 1
            while (end < line.length && line[end] === '*') end++
            if (end - i === 1) indices.push(i)
            i = end
        } else {
            i++
        }
    }
    return indices
}

const normalizeItalicSpacingLine = (line: string): string => {
    const indices = findStandaloneAsterisks(line)
    if (indices.length < 2) return line

    const isBulletLine = /^[ \t]*\*[ \t]+/.test(line)
    const startIndex = isBulletLine && indices.length % 2 === 1 ? 1 : 0
    if (indices.length - startIndex < 2) return line

    let out = ''
    let cursor = 0
    for (let i = startIndex; i + 1 < indices.length; i += 2) {
        const open = indices[i]
        const close = indices[i + 1]
        const inner = line.slice(open + 1, close)
        const trimmed = inner.replace(/^[ \t]+|[ \t]+$/g, '')
        if (!trimmed || trimmed === inner || trimmed.startsWith('*') || trimmed.endsWith('*')) {
            continue
        }
        out += line.slice(cursor, open) + `*${trimmed}*`
        cursor = close + 1
    }
    if (cursor === 0) return line
    return out + line.slice(cursor)
}

export const normalizeItalicSpacing = (text: string): string =>
    text.split('\n').map(normalizeItalicSpacingLine).join('\n')

const sanitizeAssistantText = (text: string): string => {
    const withoutReasoning = splitReasoning(text).text.trim()
    if (!withoutReasoning) return ''
    return normalizeItalicSpacing(withoutReasoning)
}

type ContentPart = { type?: string; text?: unknown; [key: string]: unknown }

const isTextPart = (part: unknown): part is ContentPart & { type: 'text' | 'input_text'; text: string } =>
    Boolean(
        part &&
            typeof part === 'object' &&
            ((part as ContentPart).type === 'text' || (part as ContentPart).type === 'input_text') &&
            typeof (part as ContentPart).text === 'string'
    )

const cloneContentParts = (content: unknown): ContentPart[] => {
    if (typeof content === 'string') {
        return content ? [{ type: 'text', text: content }] : []
    }
    if (Array.isArray(content)) {
        return content.map((part) => (part && typeof part === 'object' ? { ...part } : part))
    }
    return []
}

const mergeMessageContent = (first: unknown, second: unknown): unknown => {
    if (typeof first === 'string' && typeof second === 'string') {
        if (!first) return second
        if (!second) return first
        return `${first}\n\n${second}`
    }
    const mergedParts = cloneContentParts(first)
    const nextParts = cloneContentParts(second)
    for (const part of nextParts) {
        const tail = mergedParts.at(-1)
        if (isTextPart(tail) && isTextPart(part) && tail.type === part.type) {
            tail.text = tail.text && part.text ? `${tail.text}\n\n${part.text}` : tail.text || part.text
        } else {
            mergedParts.push(part)
        }
    }
    return mergedParts
}

export const sanitizeOutboundMessages = (
    messages: Message[],
    options: { assistantRole?: string; contentName?: string } = {}
): Message[] => {
    const assistantRole = options.assistantRole ?? 'assistant'
    const contentName = options.contentName ?? 'content'
    const sanitized: Message[] = []

    for (const message of messages) {
        const isAssistant = message.role === assistantRole
        const rawContent = message[contentName]

        if (typeof rawContent === 'string') {
            const nextContent = isAssistant ? sanitizeAssistantText(rawContent) : rawContent
            if (isAssistant && !nextContent) continue
            sanitized.push({ ...message, [contentName]: nextContent })
            continue
        }

        if (Array.isArray(rawContent)) {
            const nextParts = rawContent
                .map((part) => {
                    if (isTextPart(part)) {
                        const nextText = isAssistant ? sanitizeAssistantText(part.text) : part.text
                        return { ...part, text: nextText }
                    }
                    return part && typeof part === 'object' ? { ...part } : part
                })
                .filter((part) => !(isAssistant && isTextPart(part) && part.text === ''))

            if (isAssistant && nextParts.length === 0) continue
            sanitized.push({ ...message, [contentName]: nextParts as Message[string] })
            continue
        }

        sanitized.push({ ...message })
    }

    const merged: Message[] = []
    for (const message of sanitized) {
        const previous = merged.at(-1)
        if (previous && previous.role === message.role) {
            previous[contentName] = mergeMessageContent(
                previous[contentName],
                message[contentName]
            ) as Message[string]
        } else {
            merged.push({ ...message })
        }
    }
    return merged
}

const isOpenRouterEndpoint = (endpoint?: string): boolean => {
    if (!endpoint) return false
    try {
        const host = new URL(endpoint.trim()).hostname.toLowerCase()
        return host === 'openrouter.ai' || host.endsWith('.openrouter.ai')
    } catch {
        return false
    }
}

const buildTitleRequest = ({
    apiConfig,
    apiValues,
    instruct,
    prompt,
}: {
    apiConfig: APIConfiguration
    apiValues: APIValues
    instruct: InstructType
    prompt: string | Message[]
}) => {
    const model = apiConfig.features.useModel
        ? { model: getModelName(apiConfig, apiValues) }
        : {}
    const cleanedPrompt =
        apiConfig.request.completionType.type === 'chatCompletions' && Array.isArray(prompt)
            ? prompt.filter((item) => {
                  if (
                      apiConfig.request.completionType.type !== 'chatCompletions' ||
                      item.role !== apiConfig.request.completionType.systemRole
                  ) {
                      return true
                  }
                  const content = item[apiConfig.request.completionType.contentName]
                  return typeof content === 'string' ? content.trim().length > 0 : Boolean(content)
              })
            : prompt
    const promptObj = { [apiConfig.request.promptKey]: cleanedPrompt }
    const emptyStop = {}
    const emptyCustom = {}

    switch (apiConfig.payload.type) {
        case 'claude':
            return claudeRequest(apiConfig, instruct, {
                payloadFields: { temperature: 0.3, max_tokens: 32 },
                model,
                stop: emptyStop,
                prompt: promptObj,
                length: 0,
                custom: emptyCustom,
                stream: false,
            })
        case 'gemini':
            return geminiRequest(apiConfig, instruct, {
                payloadFields: { temperature: 0.3, max_tokens: 32 },
                model,
                stop: emptyStop,
                prompt: promptObj,
                length: 0,
                custom: emptyCustom,
            })
        case 'ollama':
            return {
                options: { temperature: 0.3, num_predict: 32 },
                ...model,
                ...promptObj,
                raw: true,
                stream: false,
            }
        case 'horde':
            return {
                params: { temperature: 0.3, max_length: 32, n: 1 },
                ...promptObj,
                trusted_workers: false,
                slow_workers: true,
                workers: [],
                worker_blacklist: false,
                models: model.model,
                dry_run: false,
            }
        case 'custom':
        case 'openai':
        default:
            return {
                ...model,
                ...promptObj,
                temperature: 0.3,
                max_tokens: 32,
                stream: false,
                ...(isOpenRouterEndpoint(apiValues.endpoint)
                    ? { reasoning: { enabled: false } }
                    : {}),
            }
    }
}

export const buildRequest = async ({
    apiConfig,
    apiValues,
    samplers,
    instruct,
    prompt,
    stopSequence,
    isTitleGeneration = false,
}: RequestBuilderParams) => {
    const outboundPrompt =
        apiConfig.request.completionType.type === 'chatCompletions' && Array.isArray(prompt)
            ? sanitizeOutboundMessages(prompt, {
                  assistantRole: apiConfig.request.completionType.assistantRole,
                  contentName: apiConfig.request.completionType.contentName,
              })
            : prompt

    if (isTitleGeneration) {
        return buildTitleRequest({
            apiConfig,
            apiValues,
            instruct,
            prompt: outboundPrompt,
        })
    }

    const requestStops = prepareStopSequences(apiConfig, instruct, stopSequence)
    const samplerFields = getSamplerFields(apiConfig, apiValues, samplers)
    const fields = await buildFields(
        apiConfig,
        apiValues,
        samplerFields,
        requestStops,
        outboundPrompt
    )

    switch (apiConfig.payload.type) {
        case 'openai':
            return openAIRequest(fields)
        case 'ollama':
            return ollamaRequest(samplers, fields)
        case 'cohere':
            return cohereRequest(apiConfig, fields)
        case 'horde':
            return hordeRequest(fields)
        case 'claude':
            return claudeRequest(apiConfig, instruct, fields)
        case 'gemini':
            return geminiRequest(apiConfig, instruct, fields)
        case 'custom':
            return customRequest(apiConfig, apiValues, samplers, requestStops, outboundPrompt)
    }
}

const openAIRequest = async ({ payloadFields, model, stop, prompt, custom }: Field) => {
    return {
        ...payloadFields,
        ...model,
        ...stop,
        ...prompt,
        ...custom,
    }
}

const ollamaRequest = async (
    samplers: SamplerConfigData,
    { payloadFields, model, stop, prompt, custom }: Field
) => {
    let keep_alive: number | undefined = 5
    if (!isSamplerEnabled(samplers, SamplerID.KEEP_ALIVE_DURATION)) {
        keep_alive = undefined
    } else if (payloadFields.keep_alive !== undefined) {
        keep_alive = payloadFields.keep_alive as number
        delete payloadFields.keep_alive
    }

    return {
        options: {
            ...payloadFields,
            ...stop,
        },
        ...(keep_alive !== undefined ? { keep_alive: keep_alive + 'm' } : {}),
        ...model,
        ...prompt,
        raw: true,
        stream: true,
        ...custom,
    }
}

const cohereRequest = async (
    config: APIConfiguration,
    { payloadFields, model, stop, prompt, custom }: Field
) => {
    if (config.request.completionType.type === 'textCompletions') {
        return
    }

    const seedObject = config.request.samplerFields.filter(
        (item) => item.samplerID === SamplerID.SEED
    )

    if (payloadFields?.[seedObject?.[0]?.externalName] === -1)
        delete payloadFields?.[seedObject?.[0]?.externalName]

    const promptData = prompt?.[config.request.promptKey]
    if (!promptData || typeof promptData === 'string') return

    const [preamble, ...history] = promptData
    const last = history.pop()
    return {
        ...payloadFields,
        ...stop,
        ...model,
        preamble: preamble.message,
        chat_history: history,
        [config.request.promptKey]: last?.message ?? '',
        ...custom,
    }
}

const extractTextFromContent = (content: unknown): string => {
    if (typeof content === 'string') return content
    if (!Array.isArray(content)) return ''
    return content
        .map((part) =>
            part &&
            typeof part === 'object' &&
            (part.type === 'text' || part.type === 'input_text') &&
            typeof part.text === 'string'
                ? part.text
                : ''
        )
        .filter(Boolean)
        .join('\n')
}

const claudeRequest = async (
    config: APIConfiguration,
    instruct: InstructType,
    { payloadFields, model, stop, prompt, custom, stream = true }: Field & { stream?: boolean }
) => {
    const systemRole =
        config.request.completionType.type === 'chatCompletions'
            ? config.request.completionType.systemRole
            : 'system'
    const promptObject = prompt?.[config.request.promptKey]
    const contentName =
        config.request.completionType.type === 'chatCompletions'
            ? config.request.completionType.contentName
            : 'content'
    const systemPrompt = Array.isArray(promptObject)
        ? promptObject
              .filter((item) => item.role === systemRole)
              .map((item) => extractTextFromContent(item[contentName]))
              .join('\n\n')
        : instruct.system_prompt
    const finalPrompt = Array.isArray(promptObject)
        ? {
              [config.request.promptKey]: promptObject.filter(
                  (item) => item.role !== systemRole && item[contentName]
              ),
          }
        : prompt
    return {
        system: systemPrompt,
        ...payloadFields,
        stream,
        ...model,
        ...stop,
        ...finalPrompt,
        ...custom,
    }
}

const GEMINI_KEY_MAP: Record<string, string | null> = {
    temperature: 'temperature',
    top_p: 'topP',
    topP: 'topP',
    top_k: 'topK',
    topK: 'topK',
    max_tokens: 'maxOutputTokens',
    max_completion_tokens: 'maxOutputTokens',
    maxOutputTokens: 'maxOutputTokens',
    presence_penalty: 'presencePenalty',
    presencePenalty: 'presencePenalty',
    frequency_penalty: 'frequencyPenalty',
    frequencyPenalty: 'frequencyPenalty',
    seed: 'seed',
    stream: null,
    max_context_length: null,
    repetition_penalty: null,
    rep_pen: null,
    repeat_penalty: null,
    generationConfig: null,
}

const geminiRequest = async (
    config: APIConfiguration,
    instruct: InstructType,
    { payloadFields, stop, prompt, custom }: Field
) => {
    const completion = config.request.completionType
    const systemRole = completion.type === 'chatCompletions' ? completion.systemRole : 'system'
    const assistantRole =
        completion.type === 'chatCompletions' ? completion.assistantRole : 'assistant'
    const contentName = completion.type === 'chatCompletions' ? completion.contentName : 'content'
    const promptObject = prompt?.[config.request.promptKey]

    const systemPrompt = Array.isArray(promptObject)
        ? promptObject
              .filter((item) => item.role === systemRole)
              .map((item) => extractTextFromContent(item[contentName]))
              .filter(Boolean)
              .join('\n\n')
        : instruct.system_prompt

    const contents = Array.isArray(promptObject)
        ? promptObject
              .filter((item) => item.role !== systemRole && item[contentName])
              .map((item) => ({
                  role: item.role === assistantRole ? 'model' : 'user',
                  parts: [{ text: extractTextFromContent(item[contentName]) }],
              }))
        : [{ role: 'user', parts: [{ text: String(promptObject ?? '') }] }]

    const generationConfig: Record<string, unknown> = {}
    if (
        payloadFields.generationConfig &&
        typeof payloadFields.generationConfig === 'object' &&
        !Array.isArray(payloadFields.generationConfig)
    ) {
        for (const [nestedKey, nestedVal] of Object.entries(payloadFields.generationConfig)) {
            if (nestedVal === undefined || nestedVal === null) continue
            const mappedNested = GEMINI_KEY_MAP[nestedKey]
            if (mappedNested === null) continue
            generationConfig[mappedNested ?? nestedKey] = nestedVal
        }
    }

    for (const [key, val] of Object.entries(payloadFields)) {
        if (val === undefined || val === null) continue
        const mappedKey = GEMINI_KEY_MAP[key]
        if (mappedKey === null) continue
        generationConfig[mappedKey ?? key] = val
    }

    const stopList = stop?.[config.request.stopKey]
    if (Array.isArray(stopList) && stopList.length > 0) {
        generationConfig.stopSequences = stopList
    }

    return {
        ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
        contents,
        ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
        ...custom,
    }
}

const hordeRequest = async ({ payloadFields, model, stop, prompt, custom }: Field) => {
    return {
        params: {
            ...payloadFields,
            n: 1,
            frmtadsnsp: false,
            frmtrmblln: false,
            frmtrmspch: false,
            frmttriminc: true,
            ...stop,
        },
        ...prompt,
        trusted_workers: false,
        slow_workers: true,
        workers: [],
        worker_blacklist: false,
        models: model.model,
        dry_run: false,
        ...custom,
    }
}

const DISABLED_SAMPLER_SENTINEL = '__CHATTERUI_DISABLED_SAMPLER__'

const stripDisabledCustomKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        return value
            .filter((item) => item !== DISABLED_SAMPLER_SENTINEL)
            .map((item) => stripDisabledCustomKeys(item))
    }
    if (value && typeof value === 'object') {
        const result: Record<string, unknown> = {}
        for (const [key, item] of Object.entries(value)) {
            if (item === DISABLED_SAMPLER_SENTINEL) continue
            result[key] = stripDisabledCustomKeys(item)
        }
        return result
    }
    return value
}

const customRequest = (
    config: APIConfiguration,
    values: APIValues,
    samplers: SamplerConfigData,
    stopSequence: string[],
    prompt: string | Message[]
) => {
    if (config.payload.type !== 'custom') return ''
    const replacements = new Map<string, string>([
        ['{{stop}}', JSON.stringify(stopSequence)],
        ['{{prompt}}', typeof prompt === 'string' ? prompt : JSON.stringify(prompt)],
        ['{{model}}', String(getModelName(config, values) ?? '')],
    ])
    let hasDisabled = false
    const setSamplerReplacement = (macro: string, samplerID: SamplerID) => {
        if (!isSamplerEnabled(samplers, samplerID)) {
            hasDisabled = true
            replacements.set(macro, JSON.stringify(DISABLED_SAMPLER_SENTINEL))
            return
        }
        replacements.set(macro, String(samplers[samplerID] ?? ''))
    }
    setSamplerReplacement('{{generated_length}}', SamplerID.GENERATED_LENGTH)
    for (const field of config.request.samplerFields) {
        const macro = Samplers[field.samplerID]?.macro
        if (macro) setSamplerReplacement(macro, field.samplerID)
    }
    // One pass: macro-like text inside the prompt must not be expanded a second time.
    const rendered = config.payload.customPayload.replace(
        /\{\{[^{}]+\}\}/g,
        (macro) => replacements.get(macro) ?? macro
    )
    if (!hasDisabled) return rendered
    try {
        const parsed = JSON.parse(rendered)
        return JSON.stringify(stripDisabledCustomKeys(parsed))
    } catch {
        return rendered.split(JSON.stringify(DISABLED_SAMPLER_SENTINEL)).join('')
    }
}

type Field = Awaited<ReturnType<typeof buildFields>>

const buildFields = async (
    config: APIConfiguration,
    values: APIValues,
    payloadFields: SamplerField,
    stopSeq: string[],
    promptData: string | Message[]
) => {
    // Model Data
    const model = config.features.useModel
        ? {
              model: getModelName(config, values),
          }
        : {}
    // Stop Sequence
    const stop =
        config.request.useStop && stopSeq.length > 0 ? { [config.request.stopKey]: stopSeq } : {}

    // Seed Data
    const seedObject = config.request.samplerFields.filter(
        (item) => item.samplerID === SamplerID.SEED
    )

    if (
        seedObject[0] &&
        config.request.removeSeedifNegative &&
        typeof payloadFields[seedObject[0].externalName] === 'number' &&
        (payloadFields[seedObject[0].externalName] as number) < 0
    ) {
        delete payloadFields?.[seedObject?.[0].externalName]
    }

    // Context Length
    const contextLengthObject = config.request.samplerFields.filter(
        (item) => item.samplerID === SamplerID.CONTEXT_LENGTH
    )

    const instructLengthField = payloadFields?.[contextLengthObject?.[0]?.externalName]
    if (instructLengthField) {
        delete payloadFields?.[contextLengthObject?.[0].externalName]
    }

    const modelLengthField = getModelContextLength(config, values)
    const instructLength =
        typeof instructLengthField === 'number' ? instructLengthField : (modelLengthField ?? 0)
    const modelLength = modelLengthField ?? instructLength
    const length = config.model.useModelContextLength
        ? Math.min(modelLength, instructLength)
        : instructLength

    if (
        !config.request.removeLength &&
        contextLengthObject[0] &&
        typeof instructLengthField === 'number'
    ) {
        payloadFields[contextLengthObject[0].externalName] = length
    }
    const prompt = { [config.request.promptKey]: promptData }

    const custom = values.customFields ? buildCustomFields(values.customFields) : {}

    return { payloadFields, model, stop, prompt, length, custom }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

const UNSAFE_CUSTOM_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const buildCustomFields = (customFieldsBody: string) => {
    const trimmed = customFieldsBody.trim()
    if (!trimmed) return {}

    if (trimmed.startsWith('{')) {
        try {
            const parsed: unknown = JSON.parse(trimmed)
            if (isPlainObject(parsed)) return parsed
        } catch {
            return {}
        }
        return {}
    }

    const fieldBody: Record<string, any> = {}

    trimmed
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .forEach((line) => {
            const eqIndex = line.indexOf('=')
            if (eqIndex === -1) return

            const key = line.slice(0, eqIndex).trim()
            if (!key) return
            const rawValue = line.slice(eqIndex + 1).trim()

            let value: any = rawValue
            try {
                value = JSON.parse(rawValue)
            } catch {}

            const parts = key.split('.').filter(Boolean)
            if (parts.length === 0 || parts.some((part) => UNSAFE_CUSTOM_KEYS.has(part))) return
            let current = fieldBody

            for (let i = 0; i < parts.length - 1; i++) {
                const part = parts[i]

                if (!isPlainObject(current[part])) {
                    current[part] = {}
                }

                current = current[part]
            }

            current[parts[parts.length - 1]] = value
        })

    return fieldBody
}

const getModelName = (config: APIConfiguration, values: APIValues) => {
    let model = undefined
    if (config.features.multipleModels) {
        model = values.model.map((item: any) => getNestedValue(item, config.model.nameParser))
    } else {
        model = getNestedValue(values.model, config.model.nameParser)
    }
    return model
}

const getModelContextLength = (config: APIConfiguration, values: APIValues): number | undefined => {
    const keys = config.model.contextSizeParser.split('.')
    const result = keys.reduce((acc, key) => acc?.[key], values.model)
    return Number.isInteger(result) ? result : undefined
}

const STRICT_NO_REPETITION_PENALTY = new Set(['claude', 'gemini', 'cohere'])

const setNestedField = (path: string, value: SamplerFieldValue): SamplerField => {
    const parts = path.split('.')
    if (parts.length === 1) return { [path]: value }
    const root: SamplerField = {}
    let current = root
    for (let i = 0; i < parts.length - 1; i++) {
        const next: SamplerField = {}
        current[parts[i]] = next
        current = next
    }
    current[parts[parts.length - 1]] = value
    return root
}

const buildReasoningField = (
    config: APIConfiguration,
    samplers: SamplerConfigData
): Record<string, string | number | boolean> | undefined => {
    const effortField = config.request.samplerFields.find(
        (item) => item.samplerID === SamplerID.REASONING_EFFORT
    )
    const excludeField = config.request.samplerFields.find(
        (item) => item.samplerID === SamplerID.REASONING_EXCLUDE
    )
    const maxTokensField = config.request.samplerFields.find(
        (item) => item.samplerID === SamplerID.REASONING_MAX_TOKENS
    )

    if (!effortField && !excludeField && !maxTokensField) return undefined

    const reasoningObj: Record<string, string | number | boolean> = {}
    let reasoningDisabled = false

    if (effortField && isSamplerEnabled(samplers, SamplerID.REASONING_EFFORT)) {
        const rawEffort = samplers[SamplerID.REASONING_EFFORT]
        const normalizedEffort =
            typeof rawEffort === 'string' ? rawEffort.trim().toLowerCase() : ''
        if (normalizedEffort === 'disabled') {
            reasoningDisabled = true
            reasoningObj.enabled = false
        } else if (
            normalizedEffort === 'low' ||
            normalizedEffort === 'medium' ||
            normalizedEffort === 'high'
        ) {
            reasoningObj[effortField.externalName || 'effort'] = normalizedEffort
        }
    }

    if (excludeField && isSamplerEnabled(samplers, SamplerID.REASONING_EXCLUDE)) {
        reasoningObj[excludeField.externalName || 'exclude'] = Boolean(
            samplers[SamplerID.REASONING_EXCLUDE]
        )
    }

    if (
        !reasoningDisabled &&
        maxTokensField &&
        isSamplerEnabled(samplers, SamplerID.REASONING_MAX_TOKENS)
    ) {
        const rawTokens = samplers[SamplerID.REASONING_MAX_TOKENS]
        if (typeof rawTokens === 'number' && Number.isFinite(rawTokens)) {
            const tokens = Math.floor(rawTokens)
            if (tokens > 0) {
                reasoningObj[maxTokensField.externalName || 'max_tokens'] = tokens
            }
        }
    }

    return Object.keys(reasoningObj).length > 0 ? reasoningObj : undefined
}

const getSamplerFields = (
    config: APIConfiguration,
    values: APIValues,
    samplers: SamplerConfigData
): SamplerField => {
    let max_length = undefined
    if (config.model.useModelContextLength) {
        max_length = getModelContextLength(config, values)
    }

    const baseFields = config.request.samplerFields
        .map((item: APISampler) => {
            if (reasoning.includes(item.samplerID)) {
                return {}
            }
            if (!isSamplerEnabled(samplers, item.samplerID)) {
                return {}
            }
            if (
                item.samplerID === SamplerID.REPETITION_PENALTY &&
                STRICT_NO_REPETITION_PENALTY.has(config.payload.type)
            ) {
                return {}
            }
            const value = samplers[item.samplerID]
            if (value === undefined || value === null) {
                return {}
            }
            const samplerItem = Samplers[item.samplerID]
            if (!samplerItem) {
                return {}
            }
            let cleanvalue = value
            if (typeof value === 'number') {
                if (!Number.isFinite(value)) {
                    return {}
                }
                const type = samplerItem.values.type
                if (
                    (type === 'float' || type === 'integer') &&
                    value === samplerItem.values.ignoreIf
                ) {
                    return {}
                }

                if (item.samplerID === 'max_length') {
                    cleanvalue = Math.min(value, max_length ?? value)
                } else if (type === 'integer') {
                    cleanvalue = Math.floor(value)
                }
            }
            if (item.samplerID === SamplerID.DRY_SEQUENCE_BREAK) {
                //@ts-expect-error. This is due to a migration
                cleanvalue = (value as string).split(',')
            }

            return setNestedField(item.externalName, cleanvalue)
        })
        .reduce<SamplerField>((acc, obj) => merge(acc, obj), {})

    const reasoningObj = buildReasoningField(config, samplers)
    if (reasoningObj) {
        baseFields.reasoning = reasoningObj
    }

    return baseFields
}

const reasoning = [
    SamplerID.REASONING_EFFORT,
    SamplerID.REASONING_EXCLUDE,
    SamplerID.REASONING_MAX_TOKENS,
]
