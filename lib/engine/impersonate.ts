import { t } from 'i18next'
import { create } from 'zustand'

import { createReasoningParser, splitReasoning } from '@lib/engine/reasoning/parser'
import { useAppModeStore } from '@lib/state/AppMode'
import { useChatInputTextStore } from '@lib/state/components/ChatInput'
import { Logger } from '@lib/state/Logger'

import { buildAndSendRequest, type CompletionReason, type RequestHandle } from './API/APIBuilder'
import {
    captureGenerationInputs,
    generationContextLimit,
    prepareGenerationContext,
} from './generation/inputs'
import { generationForChat } from './generation/state'
import { Llama } from './Local/LlamaLocal'
import { buildLocalPayload } from './Local/payload'
import { createStopFilter } from './stopSequenceFilter'

type ActiveImpersonation = {
    controller: AbortController
    request?: RequestHandle
    previousDraft: string
    hasUsableText: boolean
    mode: 'local' | 'remote'
}

type ImpersonationStoreState = {
    activeByChatId: Record<number, ActiveImpersonation>
}

export const useImpersonationState = create<ImpersonationStoreState>()(() => ({
    activeByChatId: {},
}))

export const useImpersonating = (chatId?: number): boolean =>
    useImpersonationState((state) =>
        chatId !== undefined ? Boolean(state.activeByChatId[chatId]) : false
    )

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Builds the ephemeral user-role impersonation directive.
 * Non-empty composer text is treated strictly as instructions/direction, never as verbatim dialogue.
 */
export const buildImpersonationInstruction = (userName: string, previousDraft: string): string => {
    const speaker = userName.trim() || 'User'
    const direction = previousDraft.trim()
    if (!direction) {
        return `[Impersonation Task: Write the next in-character message strictly from {{user}}'s perspective (${speaker}). Match the ongoing roleplay tone and style. Output only ${speaker}'s message with no OOC notes, no meta-commentary, and no "${speaker}:" prefix.]`
    }
    return `[Impersonation Task: Draft {{user}}'s (${speaker}) next in-character reply following these instructions:\n"""\n${direction}\n"""\nDo not treat these instructions as verbatim started dialogue. Match the ongoing roleplay tone and style. Output only ${speaker}'s message with no OOC notes, no meta-commentary, and no "${speaker}:" prefix.]`
}

/**
 * Strips an accidental exact leading `{{user}}:` or active persona name prefix (case-insensitive).
 */
export const stripLeadingPersonaPrefix = (text: string, userName?: string): string => {
    const candidates = Array.from(
        new Set(['{{user}}', userName?.trim() ?? ''].filter((item) => item.length > 0))
    )
    const leadingTrimmed = text.trimStart()
    if (candidates.length === 0) return leadingTrimmed
    const prefixRegex = new RegExp(`^(?:${candidates.map(escapeRegExp).join('|')})\\s*:\\s*`, 'i')
    return leadingTrimmed.replace(prefixRegex, '').trimStart()
}

/**
 * Removes `<think>...</think>` reasoning blocks and any accidental leading persona/user prefix.
 */
export const cleanImpersonatedDraft = (
    rawText: string,
    userName?: string,
    options?: { trimEnd?: boolean }
): string => {
    const withoutReasoning = splitReasoning(rawText).text
    const stripped = stripLeadingPersonaPrefix(withoutReasoning, userName)
    return options?.trimEnd ? stripped.trimEnd() : stripped
}

const isPotentiallyPersonaPrefix = (raw: string, userName?: string): boolean => {
    const trimmed = raw.trimStart()
    if (!trimmed) return true
    if (trimmed.includes(':') || trimmed.includes('\n')) return false
    const lower = trimmed.toLowerCase()
    const candidates = ['{{user}}:', `${(userName?.trim() ?? '').toLowerCase()}:`].filter(
        (c) => c.length > 1
    )
    return candidates.some((candidate) => candidate.startsWith(lower))
}

const clearImpersonation = (chatId: number, entry: ActiveImpersonation) => {
    useImpersonationState.setState((state) => {
        if (state.activeByChatId[chatId] !== entry) return state
        const next = { ...state.activeByChatId }
        delete next[chatId]
        return { activeByChatId: next }
    })
}

export const abortImpersonation = async (chatId: number): Promise<void> => {
    const entry = useImpersonationState.getState().activeByChatId[chatId]
    if (!entry) return
    entry.controller.abort()
    entry.request?.abort()
    if (entry.mode === 'local') {
        await Llama.useLlamaModelStore.getState().stopCompletion()
    }
}

/**
 * Generates an in-character draft for the active user persona directly into the composer input box.
 * Never inserts messages into SQLite or mutates saved chat history.
 */
export const impersonateUser = async (chatId: number): Promise<boolean> => {
    if (useImpersonationState.getState().activeByChatId[chatId]) return false
    if (generationForChat(chatId)) {
        Logger.infoToast(t('generation.errors.generationAlreadyInProgress'))
        return false
    }

    const mode = useAppModeStore.getState().appMode
    const previousDraft = useChatInputTextStore.getState().text
    const controller = new AbortController()
    const entry: ActiveImpersonation = {
        controller,
        previousDraft,
        hasUsableText: false,
        mode,
    }

    // Reserve synchronously before any awaits so double-taps cannot start competing requests.
    useImpersonationState.setState((state) => ({
        activeByChatId: { ...state.activeByChatId, [chatId]: entry },
    }))
    useChatInputTextStore.getState().setText('')

    let rawVisibleText = ''
    let reason: CompletionReason = 'failed'

    const restoreIfEmpty = () => {
        if (!entry.hasUsableText) {
            useChatInputTextStore.getState().setText(previousDraft)
        }
    }

    try {
        const inputs = captureGenerationInputs(chatId, mode)
        const userName = inputs.user.name
        const charStop = inputs.character.name?.trim()
            ? `\n${inputs.character.name.trim()}:`
            : undefined
        const stopSequence = Array.from(
            new Set([...inputs.stopSequence, ...(charStop ? [charStop] : [])])
        )
        const instruction = buildImpersonationInstruction(userName, previousDraft)
        const impersonateInputs = {
            ...inputs,
            stopSequence,
            trailingUserInstruction: instruction,
        }

        const parser = createReasoningParser()
        const pushChunk = (chunk: string) => {
            if (!chunk || controller.signal.aborted) return
            const parsed = parser.push(chunk)
            if (!parsed.text) return
            rawVisibleText += parsed.text
            if (isPotentiallyPersonaPrefix(rawVisibleText, userName)) return
            const cleaned = stripLeadingPersonaPrefix(rawVisibleText, userName)
            if (cleaned.trim().length > 0) {
                entry.hasUsableText = true
                useChatInputTextStore.getState().setText(cleaned)
            }
        }

        const finalizeDraft = () => {
            const flushed = parser.finish()
            if (flushed.text) rawVisibleText += flushed.text
            const finalDraft = cleanImpersonatedDraft(rawVisibleText, userName, { trimEnd: true })
            if (finalDraft.trim().length > 0) {
                entry.hasUsableText = true
                useChatInputTextStore.getState().setText(finalDraft.trimStart())
            } else {
                entry.hasUsableText = false
                useChatInputTextStore.getState().setText(previousDraft)
            }
        }

        if (mode === 'local') {
            const modelContext = Llama.useLlamaModelStore.getState().context
            if (!modelContext) {
                Logger.warnToast(t('model.toast.noModelLoaded'))
                restoreIfEmpty()
                return false
            }
            impersonateInputs.activateLocalTokenizer()
            const payload = await buildLocalPayload(impersonateInputs, { recordStats: false })
            if (controller.signal.aborted) {
                reason = 'cancelled'
                restoreIfEmpty()
                return false
            }
            if (!payload) {
                Logger.warnToast(t('generation.errors.failedToBuildPayload'))
                restoreIfEmpty()
                return false
            }
            const stopFilter = createStopFilter(stopSequence)
            await modelContext.completion(payload, (data) => {
                if (controller.signal.aborted) return
                if (typeof data?.token === 'string') pushChunk(stopFilter.push(data.token))
            })
            pushChunk(stopFilter.flush())
            if (controller.signal.aborted) {
                reason = 'cancelled'
                restoreIfEmpty()
                return false
            }
            finalizeDraft()
            reason = 'completed'
            return entry.hasUsableText
        }

        const apiConfig = impersonateInputs.apiConfig
        const apiValues = impersonateInputs.apiValues
        if (!apiConfig || !apiValues) {
            Logger.errorToast(t('generation.errors.failedToOrchestrateRequestBuild'))
            restoreIfEmpty()
            return false
        }

        const samplers = { ...impersonateInputs.samplers }
        const maxLength = Math.max(0, generationContextLimit(impersonateInputs) - samplers.genamt)
        const context = await prepareGenerationContext(impersonateInputs, { recordStats: false })
        if (controller.signal.aborted) {
            reason = 'cancelled'
            restoreIfEmpty()
            return false
        }

        const request = buildAndSendRequest({
            ...context,
            trailingUserInstruction: instruction,
            signal: controller.signal,
            apiConfig,
            apiValues,
            samplers,
            stopSequence,
            maxLength,
            onData: (output) => {
                if (output.type === 'text') pushChunk(output.content)
            },
            stopGenerating: (completionReason) => {
                reason = completionReason
            },
        })
        entry.request = request
        await request.done

        if (reason === 'failed') {
            restoreIfEmpty()
            return false
        }
        if (reason === 'cancelled') {
            if (!entry.hasUsableText) restoreIfEmpty()
            else {
                const cleaned = cleanImpersonatedDraft(rawVisibleText, userName, { trimEnd: true })
                if (cleaned.trim().length > 0) useChatInputTextStore.getState().setText(cleaned)
                else restoreIfEmpty()
            }
            return false
        }
        finalizeDraft()
        return entry.hasUsableText
    } catch (error) {
        if (!controller.signal.aborted) {
            Logger.errorToast(t('generation.errors.completionFailed'), error)
        }
        restoreIfEmpty()
        return false
    } finally {
        clearImpersonation(chatId, entry)
    }
}
