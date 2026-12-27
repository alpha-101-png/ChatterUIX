export const normalizeLorebookId = (id: number | string): string | null => {
    const raw = String(id).trim()
    if (!raw) return null
    const parsed = Number(raw)
    if (!Number.isInteger(parsed) || parsed < 0) return null
    return String(parsed)
}

export const normalizeLorebookIds = (ids: readonly (number | string)[]): string[] => {
    const seen = new Set<string>()
    const result: string[] = []
    for (const id of ids) {
        const normalized = normalizeLorebookId(id)
        if (!normalized || seen.has(normalized)) continue
        seen.add(normalized)
        result.push(normalized)
    }
    return result
}

export const parseNumericLorebookIds = (ids: readonly (number | string)[]): number[] => {
    const seen = new Set<number>()
    const result: number[] = []
    for (const id of ids) {
        const parsed = Number(id)
        if (!Number.isInteger(parsed) || parsed < 0 || seen.has(parsed)) continue
        seen.add(parsed)
        result.push(parsed)
    }
    return result
}
