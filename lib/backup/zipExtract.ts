import { Directory, File, FileMode, type FileHandle } from 'expo-file-system'

const LOCAL_FILE_HEADER_SIG = 0x04034b50
const CENTRAL_FILE_HEADER_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const ZIP64_EOCD_LOCATOR_SIG = 0x07064b50
const ZIP64_EOCD_SIG = 0x06064b50

const EOCD_MIN_SIZE = 22
const MAX_ZIP_COMMENT_LENGTH = 0xffff
const MAX_EOCD_TAIL_BYTES = EOCD_MIN_SIZE + MAX_ZIP_COMMENT_LENGTH // 65,557 bytes
const LOCAL_HEADER_FIXED_SIZE = 30
const CENTRAL_HEADER_FIXED_SIZE = 46
const ZIP64_LOCATOR_SIZE = 20
const ZIP64_EOCD_MIN_SIZE = 56

const UINT16_MAX = 0xffff
const UINT32_MAX = 0xffffffff

const COMPRESSION_STORE = 0
const COMPRESSION_DEFLATE = 8

// Keep each JS/native slice bounded to 2 MB so peak heap stays well below 20 MB.
export const ZIP_READ_CHUNK_SIZE = 2 * 1024 * 1024
const INFLATE_OUTPUT_CHUNK_SIZE = 256 * 1024
const YIELD_BYTE_INTERVAL = 4 * 1024 * 1024
const YIELD_ENTRY_INTERVAL = 20

type PakoInflator = {
    err: number
    msg: string
    ended: boolean
    strm: { msg: string }
    onData: (chunk: Uint8Array) => void
    onEnd: (status: number) => void
    push: (data: Uint8Array, mode?: boolean | number) => boolean
}

type PakoModule = {
    Inflate: new (options: { raw?: boolean; chunkSize?: number }) => PakoInflator
}

const pako = require('pako') as PakoModule

const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : undefined

const toDataView = (bytes: Uint8Array) =>
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

const readUint64LE = (view: DataView, offset: number): number => {
    const low = view.getUint32(offset, true)
    const high = view.getUint32(offset + 4, true)
    const value = high * 0x100000000 + low
    if (!Number.isSafeInteger(value)) {
        throw new Error('ZIP64 offset or size exceeds safe integer limit')
    }
    return value
}

const decodeUtf8 = (bytes: Uint8Array): string => {
    if (utf8Decoder) return utf8Decoder.decode(bytes)
    let out = ''
    for (let i = 0; i < bytes.length;) {
        const b0 = bytes[i++]
        if (b0 < 0x80) {
            out += String.fromCharCode(b0)
        } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
            out += String.fromCharCode(((b0 & 0x1f) << 6) | (bytes[i++] & 0x3f))
        } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
            out += String.fromCharCode(
                ((b0 & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
            )
        } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
            const codePoint =
                ((b0 & 0x07) << 18) |
                ((bytes[i++] & 0x3f) << 12) |
                ((bytes[i++] & 0x3f) << 6) |
                (bytes[i++] & 0x3f)
            const adjusted = codePoint - 0x10000
            out += String.fromCharCode(0xd800 | (adjusted >> 10), 0xdc00 | (adjusted & 0x3ff))
        } else {
            out += '\ufffd'
        }
    }
    return out
}

const computeCrc32 = (bytes: Uint8Array): number => {
    let crc = 0xffffffff
    for (let i = 0; i < bytes.length; i++) {
        crc ^= bytes[i]
        for (let bit = 0; bit < 8; bit++) {
            crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
        }
    }
    return (crc ^ 0xffffffff) >>> 0
}

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const openReadHandle = (file: File): FileHandle => {
    const mode = (FileMode as typeof FileMode | undefined)?.ReadOnly
    return mode ? file.open(mode) : file.open()
}

const openWriteHandle = (file: File): FileHandle => {
    const mode =
        (FileMode as typeof FileMode | undefined)?.Truncate ??
        (FileMode as typeof FileMode | undefined)?.WriteOnly
    return mode ? file.open(mode) : file.open()
}

const readExact = (handle: FileHandle, offset: number, length: number): Uint8Array => {
    if (length === 0) return new Uint8Array(0)
    if (length < 0 || !Number.isSafeInteger(offset)) {
        throw new Error('Invalid read bounds in backup ZIP')
    }
    handle.offset = offset
    const result = new Uint8Array(length)
    let readTotal = 0
    while (readTotal < length) {
        const toRead = Math.min(ZIP_READ_CHUNK_SIZE, length - readTotal)
        const chunk = handle.readBytes(toRead)
        if (chunk.length === 0) throw new Error('Unexpected end of backup ZIP file')
        // Fast path: avoid copying when the entire slice arrives in one read.
        if (readTotal === 0 && chunk.length === length) return chunk
        const copyLen = Math.min(chunk.length, length - readTotal)
        result.set(copyLen === chunk.length ? chunk : chunk.subarray(0, copyLen), readTotal)
        readTotal += copyLen
    }
    return result
}

class ChunkedHandleReader {
    private buffer = new Uint8Array(0)
    private bufferPos = 0
    private fileCursor: number
    private readonly endOffset: number

    constructor(
        private readonly handle: FileHandle,
        startOffset: number,
        length: number
    ) {
        this.fileCursor = startOffset
        this.endOffset = startOffset + length
    }

    private ensure(bytesNeeded: number): void {
        const buffered = this.buffer.length - this.bufferPos
        if (buffered >= bytesNeeded) return
        const remainingInFile = this.endOffset - this.fileCursor
        if (buffered + remainingInFile < bytesNeeded) {
            throw new Error('Unexpected end of ZIP central directory')
        }
        const readAmount = Math.min(
            remainingInFile,
            Math.max(ZIP_READ_CHUNK_SIZE, bytesNeeded - buffered)
        )
        const nextChunk = readExact(this.handle, this.fileCursor, readAmount)
        this.fileCursor += nextChunk.length
        const merged = new Uint8Array(buffered + nextChunk.length)
        if (buffered > 0) {
            merged.set(this.buffer.subarray(this.bufferPos), 0)
        }
        merged.set(nextChunk, buffered)
        this.buffer = merged
        this.bufferPos = 0
    }

    readBytes(length: number): Uint8Array {
        if (length === 0) return new Uint8Array(0)
        this.ensure(length)
        const slice = this.buffer.subarray(this.bufferPos, this.bufferPos + length)
        this.bufferPos += length
        return slice
    }

    readView(length: number): DataView {
        return toDataView(this.readBytes(length))
    }
}

type CentralDirectoryLocation = {
    totalEntries: number
    centralDirSize: number
    centralDirOffset: number
}

type ZipEntryMeta = {
    name: string
    parts: string[]
    isDir: boolean
    compressionMethod: number
    compressedSize: number
    uncompressedSize: number
    localHeaderOffset: number
}

const locateCentralDirectory = (handle: FileHandle, fileSize: number): CentralDirectoryLocation => {
    if (fileSize < EOCD_MIN_SIZE) {
        throw new Error('Invalid backup file: archive is too small to be a ZIP')
    }
    const tailLength = Math.min(fileSize, MAX_EOCD_TAIL_BYTES)
    const tailOffset = fileSize - tailLength
    const tail = readExact(handle, tailOffset, tailLength)
    const tailView = toDataView(tail)

    let eocdTailPos = -1
    let fallbackEocdTailPos = -1
    for (let i = tail.length - EOCD_MIN_SIZE; i >= 0; i--) {
        if (
            tail[i] === 0x50 &&
            tail[i + 1] === 0x4b &&
            tail[i + 2] === 0x05 &&
            tail[i + 3] === 0x06
        ) {
            const commentLength = tailView.getUint16(i + 20, true)
            if (i + EOCD_MIN_SIZE + commentLength === tail.length) {
                eocdTailPos = i
                break
            }
            if (fallbackEocdTailPos === -1 && i + EOCD_MIN_SIZE + commentLength <= tail.length) {
                fallbackEocdTailPos = i
            }
        }
    }
    if (eocdTailPos === -1) eocdTailPos = fallbackEocdTailPos
    if (eocdTailPos === -1) {
        throw new Error('Invalid backup file: ZIP End of Central Directory not found')
    }

    const diskNumber = tailView.getUint16(eocdTailPos + 4, true)
    const centralDirDisk = tailView.getUint16(eocdTailPos + 6, true)
    const entriesOnDisk = tailView.getUint16(eocdTailPos + 8, true)
    let totalEntries = tailView.getUint16(eocdTailPos + 10, true)
    let centralDirSize = tailView.getUint32(eocdTailPos + 12, true)
    let centralDirOffset = tailView.getUint32(eocdTailPos + 16, true)

    const needsZip64 =
        diskNumber === UINT16_MAX ||
        centralDirDisk === UINT16_MAX ||
        entriesOnDisk === UINT16_MAX ||
        totalEntries === UINT16_MAX ||
        centralDirSize === UINT32_MAX ||
        centralDirOffset === UINT32_MAX

    if (needsZip64) {
        const eocdFileOffset = tailOffset + eocdTailPos
        if (eocdFileOffset < ZIP64_LOCATOR_SIZE) {
            throw new Error('Corrupted ZIP64 backup: missing ZIP64 locator')
        }
        const locatorBytes =
            eocdTailPos >= ZIP64_LOCATOR_SIZE
                ? tail.subarray(eocdTailPos - ZIP64_LOCATOR_SIZE, eocdTailPos)
                : readExact(handle, eocdFileOffset - ZIP64_LOCATOR_SIZE, ZIP64_LOCATOR_SIZE)
        const locatorView = toDataView(locatorBytes)
        if (locatorView.getUint32(0, true) !== ZIP64_EOCD_LOCATOR_SIG) {
            throw new Error('Corrupted ZIP64 backup: invalid ZIP64 locator signature')
        }
        const totalDisks = locatorView.getUint32(16, true)
        if (totalDisks > 1) {
            throw new Error('Multi-volume backup archives are not supported')
        }
        const zip64EocdOffset = readUint64LE(locatorView, 8)
        if (zip64EocdOffset + ZIP64_EOCD_MIN_SIZE > fileSize) {
            throw new Error('Corrupted ZIP64 backup: ZIP64 EOCD out of bounds')
        }
        const z64View = toDataView(readExact(handle, zip64EocdOffset, ZIP64_EOCD_MIN_SIZE))
        if (z64View.getUint32(0, true) !== ZIP64_EOCD_SIG) {
            throw new Error('Corrupted ZIP64 backup: invalid ZIP64 EOCD signature')
        }
        if (z64View.getUint32(16, true) !== 0 || z64View.getUint32(20, true) !== 0) {
            throw new Error('Multi-volume backup archives are not supported')
        }
        totalEntries = readUint64LE(z64View, 32)
        centralDirSize = readUint64LE(z64View, 40)
        centralDirOffset = readUint64LE(z64View, 48)
    } else if (diskNumber !== 0 || centralDirDisk !== 0) {
        throw new Error('Multi-volume backup archives are not supported')
    }

    if (
        centralDirOffset < 0 ||
        centralDirSize < 0 ||
        centralDirOffset + centralDirSize > fileSize ||
        totalEntries * CENTRAL_HEADER_FIXED_SIZE > centralDirSize
    ) {
        throw new Error('Corrupted backup ZIP: invalid central directory bounds')
    }

    return { totalEntries, centralDirSize, centralDirOffset }
}

const parseEntryExtraFields = (
    extraFieldBytes: Uint8Array,
    fileNameBytes: Uint8Array,
    useUtf8Flag: boolean,
    uncompressedSize: number,
    compressedSize: number,
    localHeaderOffset: number
) => {
    const view = toDataView(extraFieldBytes)
    let resolvedUncompressed = uncompressedSize
    let resolvedCompressed = compressedSize
    let resolvedLocalOffset = localHeaderOffset
    let unicodePath: string | undefined

    let pos = 0
    while (pos + 4 <= extraFieldBytes.length) {
        const headerId = view.getUint16(pos, true)
        const dataSize = view.getUint16(pos + 2, true)
        const dataStart = pos + 4
        const dataEnd = dataStart + dataSize
        if (dataEnd > extraFieldBytes.length) break

        if (headerId === 0x0001) {
            let z64Pos = 0
            if (resolvedUncompressed === UINT32_MAX && z64Pos + 8 <= dataSize) {
                resolvedUncompressed = readUint64LE(view, dataStart + z64Pos)
                z64Pos += 8
            }
            if (resolvedCompressed === UINT32_MAX && z64Pos + 8 <= dataSize) {
                resolvedCompressed = readUint64LE(view, dataStart + z64Pos)
                z64Pos += 8
            }
            if (resolvedLocalOffset === UINT32_MAX && z64Pos + 8 <= dataSize) {
                resolvedLocalOffset = readUint64LE(view, dataStart + z64Pos)
            }
        } else if (headerId === 0x7075 && !useUtf8Flag && dataSize >= 5) {
            const version = extraFieldBytes[dataStart]
            const expectedCrc = view.getUint32(dataStart + 1, true)
            if (version === 1 && computeCrc32(fileNameBytes) === expectedCrc) {
                unicodePath = decodeUtf8(extraFieldBytes.subarray(dataStart + 5, dataEnd))
            }
        }
        pos = dataEnd
    }

    return {
        uncompressedSize: resolvedUncompressed,
        compressedSize: resolvedCompressed,
        localHeaderOffset: resolvedLocalOffset,
        unicodePath,
    }
}

const validateEntryPath = (name: string): string[] | null => {
    const normalized = name.replace(/\/+$/, '')
    if (!normalized) return null
    if (name.startsWith('/') || name.includes('\\') || name.includes('\0')) {
        throw new Error('Invalid entry path in backup')
    }
    const parts = normalized.split('/')
    if (parts.some((part) => !part || part === '.' || part === '..')) {
        throw new Error('Invalid entry path in backup')
    }
    return parts
}

const readCentralDirectoryEntries = (
    handle: FileHandle,
    location: CentralDirectoryLocation
): ZipEntryMeta[] => {
    const reader = new ChunkedHandleReader(
        handle,
        location.centralDirOffset,
        location.centralDirSize
    )
    const entries: ZipEntryMeta[] = []

    for (let i = 0; i < location.totalEntries; i++) {
        const hdr = reader.readView(CENTRAL_HEADER_FIXED_SIZE)
        if (hdr.getUint32(0, true) !== CENTRAL_FILE_HEADER_SIG) {
            throw new Error('Corrupted backup ZIP: invalid central directory entry')
        }
        const bitFlag = hdr.getUint16(8, true)
        if ((bitFlag & 0x0001) !== 0) {
            throw new Error('Encrypted backup archives are not supported')
        }
        const compressionMethod = hdr.getUint16(10, true)
        const compressedSizeRaw = hdr.getUint32(20, true)
        const uncompressedSizeRaw = hdr.getUint32(24, true)
        const fileNameLength = hdr.getUint16(28, true)
        const extraFieldLength = hdr.getUint16(30, true)
        const fileCommentLength = hdr.getUint16(32, true)
        const externalAttributes = hdr.getUint32(38, true)
        const localHeaderOffsetRaw = hdr.getUint32(42, true)

        const fileNameBytes = reader.readBytes(fileNameLength)
        const extraFieldBytes = reader.readBytes(extraFieldLength)
        if (fileCommentLength > 0) reader.readBytes(fileCommentLength)

        const useUtf8Flag = (bitFlag & 0x0800) !== 0
        const extra = parseEntryExtraFields(
            extraFieldBytes,
            fileNameBytes,
            useUtf8Flag,
            uncompressedSizeRaw,
            compressedSizeRaw,
            localHeaderOffsetRaw
        )
        const name = extra.unicodePath ?? decodeUtf8(fileNameBytes)
        const parts = validateEntryPath(name)
        if (!parts) continue

        const unixFileType = (externalAttributes >>> 16) & 0o170000
        const isDir =
            name.endsWith('/') || (externalAttributes & 0x10) !== 0 || unixFileType === 0o040000

        if (
            !isDir &&
            compressionMethod !== COMPRESSION_STORE &&
            compressionMethod !== COMPRESSION_DEFLATE
        ) {
            throw new Error(`Unsupported compression method in backup ZIP: ${compressionMethod}`)
        }

        entries.push({
            name,
            parts,
            isDir,
            compressionMethod,
            compressedSize: extra.compressedSize,
            uncompressedSize: extra.uncompressedSize,
            localHeaderOffset: extra.localHeaderOffset,
        })
    }

    return entries
}

const resolveEntryDataOffset = (
    handle: FileHandle,
    entry: ZipEntryMeta,
    fileSize: number
): number => {
    if (entry.localHeaderOffset + LOCAL_HEADER_FIXED_SIZE > fileSize) {
        throw new Error(`Corrupted backup ZIP: local header out of bounds for ${entry.name}`)
    }
    const localHeader = toDataView(
        readExact(handle, entry.localHeaderOffset, LOCAL_HEADER_FIXED_SIZE)
    )
    if (localHeader.getUint32(0, true) !== LOCAL_FILE_HEADER_SIG) {
        throw new Error(`Corrupted backup ZIP: invalid local file header for ${entry.name}`)
    }
    const fileNameLength = localHeader.getUint16(26, true)
    const extraFieldLength = localHeader.getUint16(28, true)
    const dataOffset =
        entry.localHeaderOffset + LOCAL_HEADER_FIXED_SIZE + fileNameLength + extraFieldLength
    if (dataOffset + entry.compressedSize > fileSize) {
        throw new Error(`Corrupted backup ZIP: entry payload out of bounds for ${entry.name}`)
    }
    return dataOffset
}

const extractStoredEntry = async (
    handle: FileHandle,
    dataOffset: number,
    entry: ZipEntryMeta,
    targetFile: File,
    trackYield: (bytes: number) => Promise<void>
) => {
    if (entry.compressedSize !== entry.uncompressedSize) {
        throw new Error(`Corrupted backup ZIP: size mismatch for stored entry ${entry.name}`)
    }
    if (entry.uncompressedSize === 0) {
        targetFile.write(new Uint8Array(0))
        return
    }
    if (entry.uncompressedSize <= ZIP_READ_CHUNK_SIZE) {
        const bytes = readExact(handle, dataOffset, entry.uncompressedSize)
        targetFile.write(bytes)
        await trackYield(bytes.length)
        return
    }

    targetFile.create({ intermediates: true, overwrite: true })
    const outHandle = openWriteHandle(targetFile)
    try {
        let written = 0
        while (written < entry.uncompressedSize) {
            const len = Math.min(ZIP_READ_CHUNK_SIZE, entry.uncompressedSize - written)
            const chunk = readExact(handle, dataOffset + written, len)
            outHandle.writeBytes(chunk)
            written += chunk.length
            await trackYield(chunk.length)
        }
    } finally {
        outHandle.close()
    }
}

const createRawInflator = (
    entry: ZipEntryMeta,
    chunkSize: number,
    onChunk: (outChunk: Uint8Array) => void
) => {
    const inflator = new pako.Inflate({ raw: true, chunkSize })
    let totalWritten = 0
    inflator.onData = (outChunk: Uint8Array) => {
        if (outChunk.length === 0) return
        if (totalWritten + outChunk.length > entry.uncompressedSize) {
            throw new Error(
                `Corrupted backup ZIP: inflated payload exceeds expected size for ${entry.name}`
            )
        }
        onChunk(outChunk)
        totalWritten += outChunk.length
    }
    inflator.onEnd = (status: number) => {
        inflator.err = status
        inflator.msg = inflator.strm.msg
    }
    return {
        inflator,
        getTotalWritten: () => totalWritten,
    }
}

const extractDeflatedEntry = async (
    handle: FileHandle,
    dataOffset: number,
    entry: ZipEntryMeta,
    targetFile: File,
    trackYield: (bytes: number) => Promise<void>
) => {
    if (entry.compressedSize === 0) {
        if (entry.uncompressedSize !== 0) {
            throw new Error(`Corrupted backup ZIP: empty compressed stream for ${entry.name}`)
        }
        targetFile.write(new Uint8Array(0))
        return
    }

    if (
        entry.compressedSize <= ZIP_READ_CHUNK_SIZE &&
        entry.uncompressedSize <= ZIP_READ_CHUNK_SIZE
    ) {
        const compressed = readExact(handle, dataOffset, entry.compressedSize)
        const output = new Uint8Array(entry.uncompressedSize)
        let writeOffset = 0
        const { inflator, getTotalWritten } = createRawInflator(
            entry,
            Math.min(INFLATE_OUTPUT_CHUNK_SIZE, Math.max(1024, entry.uncompressedSize)),
            (outChunk) => {
                output.set(outChunk, writeOffset)
                writeOffset += outChunk.length
            }
        )
        const ok = inflator.push(compressed, true)
        if (!ok || inflator.err || !inflator.ended) {
            throw new Error(
                `Failed to decompress backup entry ${entry.name}: ${inflator.msg || 'inflate error'}`
            )
        }
        if (getTotalWritten() !== entry.uncompressedSize) {
            throw new Error(`Corrupted backup ZIP: uncompressed size mismatch for ${entry.name}`)
        }
        targetFile.write(output)
        await trackYield(entry.compressedSize)
        return
    }

    targetFile.create({ intermediates: true, overwrite: true })
    const outHandle = openWriteHandle(targetFile)
    try {
        const { inflator, getTotalWritten } = createRawInflator(
            entry,
            INFLATE_OUTPUT_CHUNK_SIZE,
            (outChunk) => outHandle.writeBytes(outChunk)
        )

        let offset = 0
        while (offset < entry.compressedSize && !inflator.ended) {
            const len = Math.min(ZIP_READ_CHUNK_SIZE, entry.compressedSize - offset)
            const isLast = offset + len >= entry.compressedSize
            const chunk = readExact(handle, dataOffset + offset, len)
            const ok = inflator.push(chunk, isLast)
            if (!ok || inflator.err) {
                throw new Error(
                    `Failed to decompress backup entry ${entry.name}: ${inflator.msg || 'inflate error'}`
                )
            }
            offset += len
            await trackYield(chunk.length)
        }

        if (!inflator.ended) {
            const ok = inflator.push(new Uint8Array(0), true)
            if (!ok || inflator.err || !inflator.ended) {
                throw new Error(
                    `Failed to finish decompressing backup entry ${entry.name}: ${inflator.msg || 'truncated stream'}`
                )
            }
        }

        if (getTotalWritten() !== entry.uncompressedSize) {
            throw new Error(`Corrupted backup ZIP: uncompressed size mismatch for ${entry.name}`)
        }
    } finally {
        outHandle.close()
    }
}

export const extractZipToDirectory = async (
    archive: File,
    destination: Directory,
    onProgress?: (percent: number) => void
): Promise<void> => {
    const handle = openReadHandle(archive)
    try {
        const fileSize = handle.size ?? archive.size
        if (fileSize == null || !Number.isSafeInteger(fileSize) || fileSize < 0) {
            throw new Error('Cannot determine backup ZIP file size')
        }

        const cdLocation = locateCentralDirectory(handle, fileSize)
        const entries = readCentralDirectoryEntries(handle, cdLocation)
        const total = Math.max(1, entries.length)
        let extracted = 0
        let bytesSinceYield = 0
        let entriesSinceYield = 0

        const trackYield = async (bytesProcessed: number) => {
            bytesSinceYield += bytesProcessed
            if (bytesSinceYield >= YIELD_BYTE_INTERVAL) {
                bytesSinceYield = 0
                entriesSinceYield = 0
                await yieldToEventLoop()
            }
        }

        for (const entry of entries) {
            if (entry.isDir) {
                new Directory(destination, ...entry.parts).create({
                    intermediates: true,
                    idempotent: true,
                })
            } else {
                const dataOffset = resolveEntryDataOffset(handle, entry, fileSize)
                const targetFile = new File(destination, ...entry.parts)
                targetFile.parentDirectory.create({ intermediates: true, idempotent: true })
                if (entry.compressionMethod === COMPRESSION_STORE) {
                    await extractStoredEntry(handle, dataOffset, entry, targetFile, trackYield)
                } else {
                    await extractDeflatedEntry(handle, dataOffset, entry, targetFile, trackYield)
                }
            }
            extracted++
            entriesSinceYield++
            onProgress?.((extracted / total) * 100)
            if (entriesSinceYield >= YIELD_ENTRY_INTERVAL) {
                entriesSinceYield = 0
                bytesSinceYield = 0
                await yieldToEventLoop()
            }
        }
    } finally {
        handle.close()
    }
}
