import type { ChatSummary } from '@db/schema'
import { Chats, type ChatMessage } from '@lib/state/chat'
import { summaryMessage, usableSummariesBefore } from '@lib/summaries/history'

// Capture the latest turn for continuation overrides; size older reads from metadata.
const CAPTURE_SIZE = 2
const METADATA_BATCH_SIZE = 128
type HistoryHint = ReturnType<typeof Chats.db.query.historyHints>[number]

export type GenerationHistory = {
    throughId: number
    cutoff: number | undefined
    retainCount?: number
    snapshots: Map<number, ChatMessage>
}

export const captureHistory = (
    chatId: number,
    includeReasoning: boolean,
    retainCount = 0
): { messages: ChatMessage[]; history: GenerationHistory } => {
    const messages = Chats.db.live
        .historyPage(chatId, { limit: CAPTURE_SIZE, includeReasoning })
        .sync()
        .reverse() as ChatMessage[]
    const throughId = messages.at(-1)?.id ?? 0
    return {
        messages,
        history: {
            throughId,
            cutoff: Chats.db.query.historyCutoff(chatId, throughId, [], retainCount),
            retainCount,
            // Reuse fetched values across preparation and deferred title generation.
            snapshots: new Map(messages.map((message) => [message.id, message])),
        },
    }
}

export const generationHistoryCutoff = (
    chatId: number,
    history: GenerationHistory,
    messages: ChatMessage[],
    retainCount = 0
) => {
    const cleared = messages
        .filter(
            (message) =>
                !message.is_user &&
                !message.swipes.some((swipe) => swipe.active && swipe.swipe.trim()) &&
                history.snapshots
                    .get(message.id)
                    ?.swipes.some((swipe) => swipe.active && swipe.swipe.trim())
        )
        .map((message) => message.id)
    if (
        cleared.length ||
        (history.retainCount !== undefined && history.retainCount !== retainCount)
    )
        return Chats.db.query.historyCutoff(chatId, history.throughId, cleared, retainCount)
    return history.cutoff
}

export const createHistoryReader = ({
    chatId,
    history,
    messages,
    includeReasoning,
    summaries,
    retainCount = 0,
    estimateOverhead = () => 0,
}: {
    chatId: number
    history: GenerationHistory
    messages: ChatMessage[]
    includeReasoning: boolean
    summaries: ChatSummary[]
    retainCount?: number
    estimateOverhead?: (hint: HistoryHint) => number
}) => {
    const selected = usableSummariesBefore(
        generationHistoryCutoff(chatId, history, messages, retainCount),
        summaries
    )
    // In-memory continuations/regenerations override the persisted active swipe.
    const overrides = new Map(messages.map((message) => [message.id, message]))
    let beforeId: number | undefined
    let exhausted = false
    let summariesPreloaded = false
    const summaryTokens: Record<number, { summarizedMessages: number; rawHistory: number }> = {}
    const buildSummaryEntry = (summary: ChatSummary) => {
        const id = -10_000 - summary.id
        const stats = Chats.db.query.historyStats(chatId, {
            throughId: summary.end_entry_id,
            fromId: summary.start_entry_id,
        })
        summaryTokens[id] = {
            summarizedMessages: stats.messageCount,
            rawHistory: stats.tokens,
        }
        return summaryMessage(id, `[Summary of earlier conversation]\n${summary.content}`)
    }
    const readWindow = (remainingTokens = Infinity) => {
        if (exhausted) return []
        const hints = Chats.db.query.historyHints(chatId, {
            throughId: history.throughId,
            beforeId,
            limit: METADATA_BATCH_SIZE,
            includeReasoning,
            excludeRanges: selected,
        })
        const candidates: { position: number; hint: HistoryHint; summary?: ChatSummary }[] = [
            ...hints.map((hint) => {
                const message = overrides.get(hint.id) ?? history.snapshots.get(hint.id)
                if (!message) return { position: hint.id, hint }
                const swipe = message.swipes.find((swipe) => swipe.active)
                return {
                    position: hint.id,
                    hint: {
                        ...hint,
                        tokens:
                            (swipe?.token_length ?? Math.ceil((swipe?.swipe.length ?? 0) / 4)) +
                            (includeReasoning
                                ? Math.ceil((swipe?.reasoning?.content.length ?? 0) / 4)
                                : 0),
                        imageTokens:
                            message.attachments.filter((item) => item.type === 'image').length *
                            512,
                    },
                }
            }),
            ...(summariesPreloaded
                ? []
                : selected
                      .filter((summary) => beforeId === undefined || summary.end_entry_id < beforeId)
                      .map((summary) => ({
                          position: summary.end_entry_id,
                          hint: {
                              id: -10_000 - summary.id,
                              is_user: true,
                              tokens: Math.ceil(
                                  `[Summary of earlier conversation]\n${summary.content}`.length / 4
                              ),
                              nameTokens: 0,
                              imageTokens: 0,
                          },
                          summary,
                      }))),
        ].sort((a, b) => b.position - a.position)
        let estimatedTokens = 0
        const window: typeof candidates = []
        for (const candidate of candidates) {
            window.push(candidate)
            estimatedTokens += Math.max(
                1,
                candidate.hint.tokens +
                    candidate.hint.imageTokens +
                    estimateOverhead(candidate.hint)
            )
            // Include the boundary item so actual tokenization can decide whether it fits.
            if (estimatedTokens >= remainingTokens || window.length >= METADATA_BATCH_SIZE) break
        }
        beforeId = window.at(-1)?.position
        exhausted = window.length === candidates.length && hints.length < METADATA_BATCH_SIZE
        return window
    }
    const read = (remainingTokens = Infinity): ChatMessage[] => {
        const window = readWindow(remainingTokens)
        const entryIds = window.filter((item) => !item.summary).map((item) => item.hint.id)
        const rows = entryIds.length
            ? (Chats.db.live
                  .historyPage(chatId, {
                      throughId: history.throughId,
                      entryIds,
                      limit: entryIds.length,
                      includeReasoning,
                  })
                  .sync() as ChatMessage[])
            : []
        for (const row of rows)
            if (!history.snapshots.has(row.id)) history.snapshots.set(row.id, row)
        const result: ChatMessage[] = []
        for (const candidate of window) {
            const summary = candidate.summary
            if (summary) {
                result.push(buildSummaryEntry(summary))
            } else {
                const message =
                    overrides.get(candidate.hint.id) ?? history.snapshots.get(candidate.hint.id)
                if (message) result.push(message)
            }
        }
        return result.reverse()
    }
    const readSummaries = (): { message: ChatMessage; position: number }[] => {
        summariesPreloaded = true
        return selected.map((summary) => ({
            position: summary.end_entry_id,
            message: buildSummaryEntry(summary),
        }))
    }
    const readHints = (remainingTokens: number) =>
        readWindow(remainingTokens)
            .map((item) => ({
                id: item.summary?.id ?? item.hint.id,
                kind: item.summary ? ('summary' as const) : ('message' as const),
                position: item.position,
                isUser: item.hint.is_user,
                tokens: Math.max(
                    0,
                    item.hint.tokens + item.hint.imageTokens + estimateOverhead(item.hint)
                ),
            }))
            .reverse()
    return { read, readHints, readSummaries, summaryTokens }
}
