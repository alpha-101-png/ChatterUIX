import merge from 'lodash.merge'

import {
    isSamplerEnabled,
    SamplerConfigData,
    SamplerID,
    Samplers,
} from '@lib/constants/SamplerData'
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
}

type SamplerFieldValue = string | number | boolean | object

type SamplerField = {
    [x: string]: SamplerFieldValue
}

export const buildRequest = async ({
    apiConfig,
    apiValues,
    samplers,
    instruct,
    prompt,
    stopSequence,
}: RequestBuilderParams) => {
    const limit = apiConfig.request.stopSequenceLimit
    const requestStops = limit === undefined ? stopSequence : stopSequence.slice(0, limit)
    const samplerFields = getSamplerFields(apiConfig, apiValues, samplers)
    const fields = await buildFields(apiConfig, apiValues, samplerFields, requestStops, prompt)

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
            return customRequest(apiConfig, apiValues, samplers, requestStops, prompt)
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
    { payloadFields, model, stop, prompt, custom }: Field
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
        stream: true,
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
    const stop = config.request.useStop ? { [config.request.stopKey]: stopSeq } : {}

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

const buildCustomFields = (customFieldsBody: string) => {
    const fieldBody: Record<string, any> = {}

    customFieldsBody
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .forEach((line) => {
            const eqIndex = line.indexOf('=')
            if (eqIndex === -1) return

            const key = line.slice(0, eqIndex).trim()
            const rawValue = line.slice(eqIndex + 1).trim()

            let value: any = rawValue
            try {
                value = JSON.parse(rawValue)
            } catch {}

            const parts = key.split('.')
            let current = fieldBody

            for (let i = 0; i < parts.length - 1; i++) {
                const part = parts[i]

                if (
                    current[part] === undefined ||
                    typeof current[part] !== 'object' ||
                    current[part] === null
                ) {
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

const getSamplerFields = (
    config: APIConfiguration,
    values: APIValues,
    samplers: SamplerConfigData
): SamplerField => {
    let max_length = undefined
    if (config.model.useModelContextLength) {
        max_length = getModelContextLength(config, values)
    }

    return config.request.samplerFields
        .map((item: APISampler) => {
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

            if (item.samplerID === SamplerID.REASONING_EFFORT && cleanvalue === 'disabled') {
                return {}
            }
            if (
                (item.samplerID === SamplerID.REASONING_EFFORT ||
                    item.samplerID === SamplerID.REASONING_MAX_TOKENS) &&
                !cleanvalue
            ) {
                return {}
            }
            if (reasoning.includes(item.samplerID)) {
                return { reasoning: { [item.externalName]: cleanvalue } }
            }
            return setNestedField(item.externalName, cleanvalue)
        })
        .reduce<SamplerField>((acc, obj) => merge(acc, obj), {})
}

const reasoning = [
    SamplerID.REASONING_EFFORT,
    SamplerID.REASONING_EXCLUDE,
    SamplerID.REASONING_MAX_TOKENS,
]
