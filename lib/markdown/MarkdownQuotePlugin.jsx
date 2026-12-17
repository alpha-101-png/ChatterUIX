const OPEN_QUOTES = {
    '“': 'english',
    '„': 'low9',
    '‟': 'reversed9',
}

const CLOSE_QUOTES = new Set(['”'])

const GUILLEMETS = new Set(['«', '»'])

const PROTECTED_SPAN_REGEX = /https?:\/\/[^\s<>]+|<\/?[A-Za-z][^>\n]*>|\b[A-Za-z_:][\w:.-]*="[^"\n]*"/gi

const getProtectedRanges = (content) => {
    const ranges = []
    PROTECTED_SPAN_REGEX.lastIndex = 0
    let match
    while ((match = PROTECTED_SPAN_REGEX.exec(content)) !== null) {
        ranges.push([match.index, match.index + match[0].length])
    }
    return ranges
}

const isIndexProtected = (index, ranges) => {
    for (let i = 0; i < ranges.length; i++) {
        if (index >= ranges[i][0] && index < ranges[i][1]) return true
    }
    return false
}

module.exports = function doubleQuotePlugin(md) {
    md.core.ruler.after('inline', 'double_quote', function (state) {
        for (const blockToken of state.tokens) {
            if (blockToken.type !== 'inline' || !blockToken.children) {
                continue
            }

            const children = blockToken.children
            const pairedOpen = new Map()
            const pairedClose = new Set()
            let pendingOpen = null
            let linkDepth = 0

            // First pass: collect only balanced quote pairs outside links, URLs, and XML/HTML tags.
            for (let tokenIndex = 0; tokenIndex < children.length; tokenIndex++) {
                const token = children[tokenIndex]
                if (token.type === 'link_open') {
                    linkDepth++
                    continue
                }
                if (token.type === 'link_close') {
                    linkDepth = Math.max(0, linkDepth - 1)
                    continue
                }
                if (token.type !== 'text' || linkDepth > 0) {
                    continue
                }

                const content = token.content
                const protectedRanges = getProtectedRanges(content)

                for (let i = 0; i < content.length; i++) {
                    if (isIndexProtected(i, protectedRanges)) continue
                    const ch = content[i]

                    let type = null
                    let quoteType = null

                    if (OPEN_QUOTES[ch]) {
                        type = 'open'
                        quoteType = OPEN_QUOTES[ch]
                    } else if (CLOSE_QUOTES.has(ch)) {
                        type = 'close'
                    } else if (ch === '"') {
                        type = 'ascii'
                        quoteType = 'ascii'
                    } else if (GUILLEMETS.has(ch)) {
                        type = 'guillemet'
                        quoteType = 'guillemet'
                    }

                    if (!type) continue

                    const key = `${tokenIndex}:${i}`
                    if (type === 'open') {
                        if (!pendingOpen) {
                            pendingOpen = { key, quoteType }
                        }
                    } else if (type === 'close') {
                        if (pendingOpen) {
                            pairedOpen.set(pendingOpen.key, pendingOpen.quoteType)
                            pairedClose.add(key)
                            pendingOpen = null
                        }
                    } else {
                        // ASCII '"' and guillemets toggle only when matching a closing quote.
                        if (pendingOpen) {
                            pairedOpen.set(pendingOpen.key, pendingOpen.quoteType)
                            pairedClose.add(key)
                            pendingOpen = null
                        } else {
                            pendingOpen = { key, quoteType }
                        }
                    }
                }
            }

            if (pairedOpen.size === 0) {
                continue
            }

            const newChildren = []

            const emitText = (content) => {
                const token = new state.Token('text', '', 0)
                token.content = content
                newChildren.push(token)
            }

            const emitOpen = (quoteType) => {
                const token = new state.Token('double_quote_open', 'span', 1)
                token.meta = { quoteType }
                newChildren.push(token)
            }

            const emitClose = () => {
                const token = new state.Token('double_quote_close', 'span', -1)
                newChildren.push(token)
            }

            for (let tokenIndex = 0; tokenIndex < children.length; tokenIndex++) {
                const token = children[tokenIndex]
                if (token.type !== 'text') {
                    newChildren.push(token)
                    continue
                }

                const content = token.content
                let lastPos = 0

                for (let i = 0; i < content.length; i++) {
                    const key = `${tokenIndex}:${i}`
                    const openQuoteType = pairedOpen.get(key)
                    const isClose = pairedClose.has(key)
                    if (!openQuoteType && !isClose) continue

                    if (i > lastPos) {
                        emitText(content.slice(lastPos, i))
                    }

                    if (openQuoteType) {
                        emitOpen(openQuoteType)
                    } else {
                        emitClose()
                    }

                    lastPos = i + 1
                }

                if (lastPos < content.length) {
                    emitText(content.slice(lastPos))
                }
            }

            blockToken.children = newChildren
        }
    })
}
