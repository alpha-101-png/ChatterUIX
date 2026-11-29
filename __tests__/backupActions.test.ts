import fs from 'fs'
import path from 'path'
import { Directory, File, Paths } from 'expo-file-system'
import JSZip from 'jszip'

const mockUriToFsPath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''))

const mockSqliteMod = process.getBuiltinModule?.('node:sqlite') as typeof import('node:sqlite')
const mockWrapNodeSqlite = (nativeDb: InstanceType<typeof mockSqliteMod.DatabaseSync>) => ({
    _native: nativeDb,
    execAsync: async (sql: string) => {
        nativeDb.exec(sql)
    },
    getFirstAsync: async <T>(sql: string) => (nativeDb.prepare(sql).get() as T) ?? null,
    getAllAsync: async <T>(sql: string) => nativeDb.prepare(sql).all() as T[],
    runAsync: async (sql: string, ...params: (string | number | null)[]) => {
        nativeDb.prepare(sql).run(...params)
    },
    withTransactionAsync: async (task: () => Promise<void>) => {
        nativeDb.exec('BEGIN')
        try {
            await task()
            nativeDb.exec('COMMIT')
        } catch (err) {
            nativeDb.exec('ROLLBACK')
            throw err
        }
    },
    closeAsync: async () => {
        nativeDb.close()
    },
})

let mockLiveSqliteDb: ReturnType<typeof mockWrapNodeSqlite>
const mockLocalDownload = jest.fn(async (_zipPath: string) => {})
const mockReloadAppAsync = jest.fn(async () => {})
const mockMigrate = jest.fn(async (_database: unknown, _migrations: unknown) => {})
const mockMmkvValues = new Map<string, string | boolean>()
const mockFsStats = {
    openHandles: 0,
    closedHandles: 0,
    maxReadBytesRequest: 0,
    bytesCallUris: [] as string[],
}

jest.mock('expo-file-system', () => {
    const nodeFs = require('fs') as typeof import('fs')
    const nodeOs = require('os') as typeof import('os')
    const nodePath = require('path') as typeof import('path')

    const tempDir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'chatteruix-backup-test-'))
    const docRootUri = `file://${tempDir}/document/`
    const cacheRootUri = `file://${tempDir}/cache/`
    const toFsPath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ''))

    const FileMode = {
        ReadWrite: 'rw',
        ReadOnly: 'r',
        WriteOnly: 'w',
        Append: 'wa',
        Truncate: 'wt',
    } as const

    class Entry {
        uri: string
        constructor(...parts: (string | { uri: string })[]) {
            const joined = parts
                .map((part) => (typeof part === 'string' ? part : part.uri))
                .reduce((acc, part) => {
                    if (!acc) return part
                    if (part.startsWith('file://')) return part
                    return `${acc.replace(/\/+$/, '')}/${part.replace(/^\/+/, '')}`
                }, '')
            if (joined.startsWith('file://')) {
                const afterScheme = joined.slice('file://'.length).replace(/\/+/g, '/')
                this.uri = `file://${afterScheme}`
            } else {
                this.uri = joined.replace(/\/+/g, '/')
            }
        }
        get name() {
            const clean = this.uri.replace(/\/+$/, '')
            return decodeURIComponent(clean.slice(clean.lastIndexOf('/') + 1))
        }
        get parentDirectory() {
            const clean = this.uri.replace(/\/+$/, '')
            return new Directory(clean.slice(0, clean.lastIndexOf('/')) + '/')
        }
        get exists() {
            return nodeFs.existsSync(toFsPath(this.uri))
        }
        delete() {
            const target = toFsPath(this.uri)
            if (nodeFs.existsSync(target)) nodeFs.rmSync(target, { recursive: true, force: true })
        }
    }

    class MockFileHandle {
        private fd: number | null
        private position = 0
        private readonly mode: string

        constructor(fsPath: string, mode: string) {
            this.mode = mode
            const flags =
                mode === 'r'
                    ? 'r'
                    : mode === 'wt' || mode === 'w'
                      ? 'w+'
                      : mode === 'wa'
                        ? 'a+'
                        : 'r+'
            if (flags !== 'r') {
                nodeFs.mkdirSync(nodePath.dirname(fsPath), { recursive: true })
                if (!nodeFs.existsSync(fsPath)) nodeFs.writeFileSync(fsPath, '')
            }
            this.fd = nodeFs.openSync(fsPath, flags)
            if (mode === 'wt') nodeFs.ftruncateSync(this.fd, 0)
            if (mode === 'wa') this.position = nodeFs.fstatSync(this.fd).size
            mockFsStats.openHandles++
        }

        get offset(): number | null {
            return this.fd === null ? null : this.position
        }

        set offset(value: number | null) {
            if (this.fd === null || value === null) return
            this.position = value
        }

        get size(): number | null {
            if (this.fd === null) return null
            return nodeFs.fstatSync(this.fd).size
        }

        readBytes(length: number): Uint8Array {
            if (this.fd === null) throw new Error('Handle is closed')
            if (this.mode === 'w' || this.mode === 'wa' || this.mode === 'wt') {
                throw new Error('Cannot read write-only handle')
            }
            mockFsStats.maxReadBytesRequest = Math.max(mockFsStats.maxReadBytesRequest, length)
            const totalSize = nodeFs.fstatSync(this.fd).size
            const available = Math.max(0, totalSize - this.position)
            const toRead = Math.min(length, available)
            if (toRead <= 0) return new Uint8Array(0)
            const buf = Buffer.allocUnsafe(toRead)
            const bytesRead = nodeFs.readSync(this.fd, buf, 0, toRead, this.position)
            this.position += bytesRead
            return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead)
        }

        writeBytes(bytes: Uint8Array): void {
            if (this.fd === null) throw new Error('Handle is closed')
            if (this.mode === 'r') throw new Error('Cannot write read-only handle')
            const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
            let written = 0
            while (written < buf.length) {
                const count = nodeFs.writeSync(
                    this.fd,
                    buf,
                    written,
                    buf.length - written,
                    this.position
                )
                this.position += count
                written += count
            }
        }

        close(): void {
            if (this.fd !== null) {
                nodeFs.closeSync(this.fd)
                this.fd = null
                mockFsStats.closedHandles++
            }
        }
    }

    class File extends Entry {
        get size() {
            const target = toFsPath(this.uri)
            return nodeFs.existsSync(target) ? nodeFs.statSync(target).size : 0
        }
        create(options?: { intermediates?: boolean; overwrite?: boolean }) {
            const target = toFsPath(this.uri)
            if (options?.intermediates) {
                nodeFs.mkdirSync(nodePath.dirname(target), { recursive: true })
            } else {
                nodeFs.mkdirSync(nodePath.dirname(target), { recursive: true })
            }
            if (options?.overwrite && nodeFs.existsSync(target)) {
                nodeFs.rmSync(target, { force: true })
            }
            nodeFs.writeFileSync(target, '')
        }
        open(mode: string = FileMode.ReadWrite) {
            return new MockFileHandle(toFsPath(this.uri), mode)
        }
        write(value: string | Uint8Array) {
            const target = toFsPath(this.uri)
            nodeFs.mkdirSync(nodePath.dirname(target), { recursive: true })
            nodeFs.writeFileSync(target, value)
        }
        textSync() {
            return nodeFs.readFileSync(toFsPath(this.uri), 'utf8')
        }
        async bytes() {
            mockFsStats.bytesCallUris.push(this.uri)
            return new Uint8Array(nodeFs.readFileSync(toFsPath(this.uri)))
        }
        async copy(dest: File) {
            const destPath = toFsPath(dest.uri)
            nodeFs.mkdirSync(nodePath.dirname(destPath), { recursive: true })
            nodeFs.copyFileSync(toFsPath(this.uri), destPath)
        }
    }

    class Directory extends Entry {
        create(_opts?: { intermediates?: boolean; idempotent?: boolean }) {
            nodeFs.mkdirSync(toFsPath(this.uri), { recursive: true })
        }
        list(): (Directory | File)[] {
            const dirPath = toFsPath(this.uri)
            if (!nodeFs.existsSync(dirPath)) return []
            return nodeFs.readdirSync(dirPath, { withFileTypes: true }).map((entry) => {
                const childUri = `${this.uri.replace(/\/+$/, '')}/${encodeURIComponent(entry.name)}`
                return entry.isDirectory() ? new Directory(childUri) : new File(childUri)
            })
        }
    }

    return {
        Directory,
        File,
        FileMode,
        Paths: {
            document: { uri: docRootUri },
            cache: { uri: cacheRootUri },
        },
    }
})
jest.mock('expo-crypto', () => ({
    randomUUID: () => 'test-uuid-1234',
}))
jest.mock('expo', () => ({
    reloadAppAsync: () => mockReloadAppAsync(),
}))
jest.mock('@vali98/react-native-fs', () => ({
    localDownload: (zipPath: string) => mockLocalDownload(zipPath),
}))
jest.mock('drizzle-orm/expo-sqlite', () => ({
    drizzle: (database: unknown) => database,
}))
jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
    migrate: (database: unknown, migrations: unknown) => mockMigrate(database, migrations),
}))
jest.mock('@db/migrations/migrations', () => ({
    __esModule: true,
    default: { journal: { entries: [] }, migrations: {} },
}))
jest.mock('@appconfig', () => ({
    __esModule: true,
    default: { expo: { version: '1.0' } },
}))
jest.mock('expo-sqlite', () => ({
    openDatabaseAsync: async (name: string, _opts?: unknown, dirUri?: string) => {
        const nodeFs = require('fs') as typeof import('fs')
        const nodePath = require('path') as typeof import('path')
        const { Paths: MockPaths } = require('expo-file-system')
        const base = dirUri
            ? mockUriToFsPath(dirUri)
            : nodePath.join(mockUriToFsPath(MockPaths.document.uri), 'SQLite')
        nodeFs.mkdirSync(base, { recursive: true })
        return mockWrapNodeSqlite(
            new mockSqliteMod.DatabaseSync(nodePath.join(base, name), {
                enableDoubleQuotedStringLiterals: true,
            })
        )
    },
    backupDatabaseAsync: async ({
        sourceDatabase,
        destDatabase,
    }: {
        sourceDatabase: { _native: InstanceType<typeof mockSqliteMod.DatabaseSync> }
        destDatabase: { _native: InstanceType<typeof mockSqliteMod.DatabaseSync> }
    }) => {
        await mockSqliteMod.backup(sourceDatabase._native, destDatabase._native.location()!)
    },
}))
jest.mock('@db/db', () => ({
    get sqliteDB() {
        return mockLiveSqliteDb
    },
}))
jest.mock('@lib/storage/MMKV', () => ({
    mmkv: {
        getAllKeys: () => [...mockMmkvValues.keys()],
        getString: (k: string) => {
            const v = mockMmkvValues.get(k)
            return typeof v === 'string' ? v : undefined
        },
        getBoolean: (k: string) => {
            const v = mockMmkvValues.get(k)
            return typeof v === 'boolean' ? v : undefined
        },
        set: (k: string, v: string | boolean) => mockMmkvValues.set(k, v),
        clearAll: () => mockMmkvValues.clear(),
    },
}))
jest.mock('@lib/engine/generation/deferredState', () => ({
    useDeferredTaskState: { getState: () => ({ tasks: {} }) },
    isDeferredTaskActive: () => false,
}))
jest.mock('@lib/engine/generation/localResource', () => ({
    useLocalModelResourceState: { getState: () => ({ operations: 0 }) },
}))
jest.mock('@lib/engine/generation/state', () => ({
    useGenerationState: { getState: () => ({ generations: {} }) },
    isActiveGeneration: () => false,
}))
jest.mock('@lib/state/characters/importState', () => ({
    useCharacterImportState: { getState: () => ({ isImporting: false }) },
}))
jest.mock('@lib/downloads/store', () => ({
    useDownloadStore: { getState: () => ({ downloads: [] }) },
}))
jest.mock('@lib/audio/state', () => ({
    useAudioState: { getState: () => ({ recording: false }) },
}))
jest.mock('@lib/audio/player', () => ({
    stopAudio: jest.fn(),
}))
jest.mock('@lib/tts/player', () => ({
    stopTTS: jest.fn(async () => {}),
}))

import { exportBackup, restoreBackup } from '../lib/backup/actions'
import { extractZipToDirectory, ZIP_READ_CHUNK_SIZE } from '../lib/backup/zipExtract'
import { Storage } from '../lib/constants/storageKeys'

const docDirPath = () => mockUriToFsPath(Paths.document.uri)
const cacheDirPath = () => mockUriToFsPath(Paths.cache.uri)
const tempRootPath = () => path.dirname(docDirPath())

const applyOfficialMigrations = (nativeDb: InstanceType<typeof mockSqliteMod.DatabaseSync>) => {
    const dir = path.join(__dirname, '../db/migrations')
    const journal = JSON.parse(fs.readFileSync(path.join(dir, 'meta/_journal.json'), 'utf8'))
    nativeDb.exec(
        'CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC);'
    )
    for (const entry of journal.entries) {
        if (entry.idx > 28) break
        nativeDb.exec(fs.readFileSync(path.join(dir, `${entry.tag}.sql`), 'utf8'))
        nativeDb
            .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
            .run(entry.tag, entry.when)
    }
    return journal.entries[28].when as number
}

const applyAllMigrations = (nativeDb: InstanceType<typeof mockSqliteMod.DatabaseSync>) => {
    const dir = path.join(__dirname, '../db/migrations')
    const journal = JSON.parse(fs.readFileSync(path.join(dir, 'meta/_journal.json'), 'utf8'))
    nativeDb.exec(
        'CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC);'
    )
    for (const entry of journal.entries) {
        nativeDb.exec(fs.readFileSync(path.join(dir, `${entry.tag}.sql`), 'utf8'))
        nativeDb
            .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
            .run(entry.tag, entry.when)
    }
}

beforeEach(() => {
    jest.clearAllMocks()
    mockMmkvValues.clear()
    mockFsStats.openHandles = 0
    mockFsStats.closedHandles = 0
    mockFsStats.maxReadBytesRequest = 0
    mockFsStats.bytesCallUris = []
    fs.rmSync(docDirPath(), { recursive: true, force: true })
    fs.rmSync(cacheDirPath(), { recursive: true, force: true })
    fs.mkdirSync(path.join(docDirPath(), 'SQLite'), { recursive: true })
    fs.mkdirSync(cacheDirPath(), { recursive: true })
    const liveNative = new mockSqliteMod.DatabaseSync(path.join(docDirPath(), 'SQLite', 'db.db'), {
        enableDoubleQuotedStringLiterals: true,
    })
    applyAllMigrations(liveNative)
    mockLiveSqliteDb = mockWrapNodeSqlite(liveNative)
})

afterAll(() => {
    fs.rmSync(tempRootPath(), { recursive: true, force: true })
})

test('exportBackup produces Vali-98 compatible ZIP with manifest, preferences, sqlite, and media excluding tokenizer', async () => {
    fs.mkdirSync(path.join(docDirPath(), 'characters'), { recursive: true })
    fs.mkdirSync(path.join(docDirPath(), 'appAssets'), { recursive: true })
    fs.mkdirSync(path.join(docDirPath(), 'attachments'), { recursive: true })
    fs.writeFileSync(path.join(docDirPath(), 'characters', '42.png'), 'avatar-bytes')
    fs.writeFileSync(path.join(docDirPath(), 'appAssets', 'bg.png'), 'bg-bytes')
    fs.writeFileSync(
        path.join(docDirPath(), 'appAssets', 'llama3tokenizer.gguf'),
        'tokenizer-bytes'
    )
    fs.writeFileSync(path.join(docDirPath(), 'attachments', 'photo.jpg'), 'photo-bytes')

    mockMmkvValues.set(
        Storage.API,
        JSON.stringify({ state: { connections: [{ id: 1, key: 'secret-key' }] }, version: 1 })
    )
    mockMmkvValues.set(
        Storage.SummarySettings,
        JSON.stringify({ state: { enabled: true, summaryRetainCount: 9 }, version: 0 })
    )

    let exportedZipBytes!: Uint8Array
    mockLocalDownload.mockImplementationOnce(async (zipPath: string) => {
        exportedZipBytes = new Uint8Array(fs.readFileSync(zipPath))
    })

    const stages: string[] = []
    await exportBackup(false, (stage) => stages.push(stage))

    expect(stages).toContain('preparing')
    expect(stages).toContain('packing')
    expect(stages).toContain('saving')

    const zip = await JSZip.loadAsync(exportedZipBytes)
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('text'))
    expect(manifest.format).toBe('chatterui-backup')
    expect(manifest.version).toBe(1)
    expect(manifest.includesApiKeys).toBe(false)

    const prefs = JSON.parse(await zip.file('preferences.json')!.async('text'))
    expect(JSON.parse(prefs[Storage.API]).state.connections[0].key).toBe('')
    expect(JSON.parse(prefs[Storage.SummarySettings]).state.summaryRetainCount).toBe(9)

    expect(await zip.file('characters/42.png')!.async('text')).toBe('avatar-bytes')
    expect(await zip.file('appAssets/bg.png')!.async('text')).toBe('bg-bytes')
    expect(zip.file('appAssets/llama3tokenizer.gguf')).toBeNull()
    expect(await zip.file('attachments/photo.jpg')!.async('text')).toBe('photo-bytes')
    expect(zip.file('database.sqlite')).not.toBeNull()
})

test('restoreBackup migrates official ChatterUI backup, enforces custom schema safeguard, and remaps cross-app attachments', async () => {
    const officialDbPath = path.join(tempRootPath(), 'official.sqlite')
    const officialDb = new mockSqliteMod.DatabaseSync(officialDbPath, {
        enableDoubleQuotedStringLiterals: true,
    })
    const officialTimestamp = applyOfficialMigrations(officialDb)

    const officialDocUri = 'file:///data/user/0/com.Vali98.ChatterUI/files/'
    officialDb
        .prepare('INSERT INTO characters (id, type, name, image_id) VALUES (?, ?, ?, ?)')
        .run(1, 'character', 'Official Char', 77)
    officialDb
        .prepare(
            'INSERT INTO chats (id, create_date, character_id, name, scroll_offset) VALUES (?, ?, ?, ?, ?)'
        )
        .run(1, 0, 1, 'Chat 1', 0)
    officialDb
        .prepare(
            'INSERT INTO chat_entries (id, chat_id, is_user, name, "order", swipe_id) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(1, 1, 0, 'Official Char', 0, 0)
    officialDb
        .prepare(
            'INSERT INTO chat_attachment (id, chat_entry_id, uri, type, mime_type, name, size) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
            1,
            1,
            `${officialDocUri}attachments/pic%201.png`,
            'image',
            'image/png',
            'pic 1.png',
            10
        )
    officialDb.close()

    const zip = new JSZip()
    zip.file(
        'manifest.json',
        JSON.stringify({
            format: 'chatterui-backup',
            version: 1,
            appVersion: '0.11.0-beta2',
            createdAt: new Date().toISOString(),
            documentUri: officialDocUri,
            schemaTimestamp: officialTimestamp,
            includesApiKeys: false,
        })
    )
    zip.file(
        'preferences.json',
        JSON.stringify({
            [Storage.SummarySettings]: JSON.stringify({ state: { enabled: true }, version: 0 }),
        })
    )
    zip.file('database.sqlite', fs.readFileSync(officialDbPath))
    zip.file('characters/77.png', 'official-avatar')
    zip.file('attachments/pic 1.png', 'pic-bytes')
    zip.folder('appAssets')

    const pickedZipPath = path.join(tempRootPath(), 'official-backup.zip')
    fs.writeFileSync(pickedZipPath, await zip.generateAsync({ type: 'uint8array' }))

    await restoreBackup(`file://${pickedZipPath}`, jest.fn())

    expect(mockMigrate).toHaveBeenCalledTimes(1)
    expect(mockReloadAppAsync).toHaveBeenCalledTimes(1)
    expect(fs.existsSync(path.join(docDirPath(), '.restore', 'ready'))).toBe(true)

    const stagedDb = new mockSqliteMod.DatabaseSync(
        path.join(docDirPath(), '.restore', 'payload', 'database.sqlite')
    )
    const tables = new Set(
        (
            stagedDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
                name: string
            }[]
        ).map((r) => r.name)
    )
    expect(tables.has('character_folders')).toBe(true)
    expect(tables.has('character_folder_members')).toBe(true)
    const charCols = stagedDb.prepare('PRAGMA table_info(characters);').all() as { name: string }[]
    expect(charCols.some((c) => c.name === 'is_pinned')).toBe(true)

    const remapped = stagedDb.prepare('SELECT uri FROM chat_attachment WHERE id = 1').get() as {
        uri: string
    }
    expect(remapped.uri).toBe(`${Paths.document.uri}attachments/pic%201.png`)
    stagedDb.close()
})

test('restoreBackup rejects zip-slip traversal paths and unexpected files cleanly', async () => {
    const backslashZip = new JSZip()
    backslashZip.file('characters\\..\\evil.txt', 'bad')
    const pickedBackslashPath = path.join(tempRootPath(), 'evil-backslash-backup.zip')
    fs.writeFileSync(pickedBackslashPath, await backslashZip.generateAsync({ type: 'uint8array' }))

    await expect(restoreBackup(`file://${pickedBackslashPath}`, jest.fn())).rejects.toThrow(
        'Invalid entry path in backup'
    )

    const traversalZip = new JSZip()
    traversalZip.file('characters/../evil.txt', 'bad')
    const pickedTraversalPath = path.join(tempRootPath(), 'evil-traversal-backup.zip')
    fs.writeFileSync(pickedTraversalPath, await traversalZip.generateAsync({ type: 'uint8array' }))

    await expect(restoreBackup(`file://${pickedTraversalPath}`, jest.fn())).rejects.toThrow(
        'Invalid entry path in backup'
    )
    expect(fs.existsSync(path.join(docDirPath(), 'evil.txt'))).toBe(false)

    const unexpectedRootZip = new JSZip()
    unexpectedRootZip.file('evil.txt', 'bad')
    const pickedUnexpectedPath = path.join(tempRootPath(), 'unexpected-root-backup.zip')
    fs.writeFileSync(
        pickedUnexpectedPath,
        await unexpectedRootZip.generateAsync({ type: 'uint8array' })
    )

    await expect(restoreBackup(`file://${pickedUnexpectedPath}`, jest.fn())).rejects.toThrow(
        'Backup manifest is missing'
    )
    expect(fs.existsSync(path.join(docDirPath(), 'evil.txt'))).toBe(false)
    expect(mockReloadAppAsync).not.toHaveBeenCalled()
    expect(mockFsStats.closedHandles).toBe(mockFsStats.openHandles)
})

test('restoreBackup extracts multi-megabyte STORE and DEFLATE entries in bounded chunks without calling File.bytes()', async () => {
    const officialDbPath = path.join(tempRootPath(), 'large-official.sqlite')
    const officialDb = new mockSqliteMod.DatabaseSync(officialDbPath, {
        enableDoubleQuotedStringLiterals: true,
    })
    const officialTimestamp = applyOfficialMigrations(officialDb)
    const officialDocUri = 'file:///data/user/0/com.Vali98.ChatterUI/files/'

    officialDb
        .prepare('INSERT INTO characters (id, type, name, image_id) VALUES (?, ?, ?, ?)')
        .run(1, 'character', 'Large Char', 88)
    officialDb
        .prepare(
            'INSERT INTO chats (id, create_date, character_id, name, scroll_offset) VALUES (?, ?, ?, ?, ?)'
        )
        .run(1, 0, 1, 'Large Chat', 0)

    // Populate > 2.5 MB of varied text across chat_entries so compressed/uncompressed database exercises streaming inflate + chunked writes.
    const insertEntry = officialDb.prepare(
        'INSERT INTO chat_entries (id, chat_id, is_user, name, "order", swipe_id) VALUES (?, ?, ?, ?, ?, ?)'
    )
    const insertSwipe = officialDb.prepare(
        'INSERT INTO chat_swipes (entry_id, swipe, send_date, gen_started, gen_finished) VALUES (?, ?, ?, ?, ?)'
    )
    officialDb.exec('BEGIN')
    for (let i = 1; i <= 180; i++) {
        insertEntry.run(i, 1, i % 2, 'Large Char', i, 0)
        const payloadText = `Entry-${i}-` + `${(i * 7919).toString(36)}-${'x'.repeat(16000)}`
        insertSwipe.run(i, payloadText, i, i, i)
    }
    officialDb.exec('COMMIT')

    officialDb
        .prepare(
            'INSERT INTO chat_attachment (id, chat_entry_id, uri, type, mime_type, name, size) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
            1,
            1,
            `${officialDocUri}attachments/large.bin`,
            'file',
            'application/octet-stream',
            'large.bin',
            2621440
        )
    officialDb.close()

    // > 2.5 MB deterministic binary payload stored uncompressed (STORE)
    const largeMedia = new Uint8Array(2.5 * 1024 * 1024)
    for (let i = 0; i < largeMedia.length; i++) {
        largeMedia[i] = (i * 31 + (i >> 8)) & 0xff
    }

    // > 2.5 MB incompressible-ish payload compressed with DEFLATE so compressedSize also exceeds 2 MB
    const largeDeflatedAsset = new Uint8Array(2.5 * 1024 * 1024)
    let seed = 0x12345678
    for (let i = 0; i < largeDeflatedAsset.length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0
        largeDeflatedAsset[i] = (seed >>> 24) & 0xff
    }

    const zip = new JSZip()
    zip.file(
        'manifest.json',
        JSON.stringify({
            format: 'chatterui-backup',
            version: 1,
            appVersion: '0.11.0-beta2',
            createdAt: new Date().toISOString(),
            documentUri: officialDocUri,
            schemaTimestamp: officialTimestamp,
            includesApiKeys: false,
        }),
        { compression: 'DEFLATE' }
    )
    zip.file(
        'preferences.json',
        JSON.stringify({
            [Storage.SummarySettings]: JSON.stringify({ state: { enabled: true }, version: 0 }),
        }),
        { compression: 'DEFLATE' }
    )
    zip.file('database.sqlite', fs.readFileSync(officialDbPath), { compression: 'DEFLATE' })
    zip.file('attachments/large.bin', largeMedia, { compression: 'STORE' })
    zip.file('appAssets/noisy.bin', largeDeflatedAsset, { compression: 'DEFLATE' })
    zip.file('characters/88.png', 'small-avatar', { compression: 'STORE' })

    const archiveComment = 'comment containing fake EOCD \x50\x4b\x05\x06 trailing'
    const pickedZipPath = path.join(tempRootPath(), 'large-backup.zip')
    fs.writeFileSync(
        pickedZipPath,
        await zip.generateAsync({ type: 'uint8array', comment: archiveComment })
    )

    const progressValues: number[] = []
    await restoreBackup(`file://${pickedZipPath}`, (stage, progress) => {
        if (stage === 'extracting' && progress !== undefined) progressValues.push(progress)
    })

    expect(mockFsStats.bytesCallUris).toEqual([])
    expect(mockFsStats.maxReadBytesRequest).toBeGreaterThan(0)
    expect(mockFsStats.maxReadBytesRequest).toBeLessThanOrEqual(ZIP_READ_CHUNK_SIZE)
    expect(mockFsStats.openHandles).toBeGreaterThan(0)
    expect(mockFsStats.closedHandles).toBe(mockFsStats.openHandles)
    expect(progressValues[0]).toBe(0)
    expect(progressValues[progressValues.length - 1]).toBe(100)

    const extractedMedia = new Uint8Array(
        fs.readFileSync(path.join(docDirPath(), '.restore', 'payload', 'attachments', 'large.bin'))
    )
    expect(extractedMedia.length).toBe(largeMedia.length)
    expect(Buffer.compare(extractedMedia, largeMedia)).toBe(0)

    const extractedDeflated = new Uint8Array(
        fs.readFileSync(path.join(docDirPath(), '.restore', 'payload', 'appAssets', 'noisy.bin'))
    )
    expect(extractedDeflated.length).toBe(largeDeflatedAsset.length)
    expect(Buffer.compare(extractedDeflated, largeDeflatedAsset)).toBe(0)

    const stagedDb = new mockSqliteMod.DatabaseSync(
        path.join(docDirPath(), '.restore', 'payload', 'database.sqlite')
    )
    const charCols = stagedDb.prepare('PRAGMA table_info(characters);').all() as { name: string }[]
    expect(charCols.some((c) => c.name === 'is_pinned')).toBe(true)
    const remapped = stagedDb.prepare('SELECT uri FROM chat_attachment WHERE id = 1').get() as {
        uri: string
    }
    expect(remapped.uri).toBe(`${Paths.document.uri}attachments/large.bin`)
    stagedDb.close()
})

test('extractZipToDirectory handles mismatched local extra fields and data descriptor flag without leaking handles', async () => {
    const payloadData = Buffer.from('hello-streamed-zip-entry', 'utf8')
    const fileName = Buffer.from('dir/hello.txt', 'utf8')
    const localExtra = Buffer.from([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff])
    const centralExtra = Buffer.from([0x11, 0x22])

    // Local File Header with bit 3 (0x0008 data descriptor) and zeroed sizes in local header
    const localHeader = Buffer.alloc(30 + fileName.length + localExtra.length)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0x0808, 6) // UTF-8 + data descriptor
    localHeader.writeUInt16LE(0, 8) // STORE
    localHeader.writeUInt32LE(0, 14) // crc32 in descriptor
    localHeader.writeUInt32LE(0, 18) // compressedSize in descriptor
    localHeader.writeUInt32LE(0, 22) // uncompressedSize in descriptor
    localHeader.writeUInt16LE(fileName.length, 26)
    localHeader.writeUInt16LE(localExtra.length, 28)
    fileName.copy(localHeader, 30)
    localExtra.copy(localHeader, 30 + fileName.length)

    const dataDescriptor = Buffer.alloc(16)
    dataDescriptor.writeUInt32LE(0x08074b50, 0)
    dataDescriptor.writeUInt32LE(0, 4)
    dataDescriptor.writeUInt32LE(payloadData.length, 8)
    dataDescriptor.writeUInt32LE(payloadData.length, 12)

    const cdOffset = localHeader.length + payloadData.length + dataDescriptor.length
    const centralHeader = Buffer.alloc(46 + fileName.length + centralExtra.length)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0x0808, 8)
    centralHeader.writeUInt16LE(0, 10) // STORE
    centralHeader.writeUInt32LE(0, 16)
    centralHeader.writeUInt32LE(payloadData.length, 20)
    centralHeader.writeUInt32LE(payloadData.length, 24)
    centralHeader.writeUInt16LE(fileName.length, 28)
    centralHeader.writeUInt16LE(centralExtra.length, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt32LE(0, 42) // localHeaderOffset
    fileName.copy(centralHeader, 46)
    centralExtra.copy(centralHeader, 46 + fileName.length)

    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)
    eocd.writeUInt16LE(1, 8)
    eocd.writeUInt16LE(1, 10)
    eocd.writeUInt32LE(centralHeader.length, 12)
    eocd.writeUInt32LE(cdOffset, 16)
    eocd.writeUInt16LE(0, 20)

    const zipPath = path.join(tempRootPath(), 'descriptor.zip')
    fs.writeFileSync(
        zipPath,
        Buffer.concat([localHeader, payloadData, dataDescriptor, centralHeader, eocd])
    )

    const dest = new Directory(Paths.cache, 'descriptor-out')
    dest.create()
    await extractZipToDirectory(new File(`file://${zipPath}`), dest)

    expect(mockFsStats.closedHandles).toBe(mockFsStats.openHandles)
    expect(
        fs.readFileSync(path.join(cacheDirPath(), 'descriptor-out', 'dir', 'hello.txt'), 'utf8')
    ).toBe('hello-streamed-zip-entry')
})

test('restoreBackup rejects non-zip and corrupted archives cleanly while closing FileHandles', async () => {
    const badFilePath = path.join(tempRootPath(), 'not-a-zip.zip')
    fs.writeFileSync(badFilePath, 'definitely not a zip file at all')

    await expect(restoreBackup(`file://${badFilePath}`, jest.fn())).rejects.toThrow(
        'ZIP End of Central Directory not found'
    )
    expect(mockFsStats.closedHandles).toBe(mockFsStats.openHandles)
    expect(fs.existsSync(path.join(docDirPath(), '.restore'))).toBe(false)

    // Corrupted compressed payload inside an otherwise valid ZIP container (long enough to guarantee DEFLATE)
    const zip = new JSZip()
    zip.file('manifest.json', JSON.stringify({ hello: 'world'.repeat(100) }), {
        compression: 'DEFLATE',
    })
    const zipBytes = Buffer.from(await zip.generateAsync({ type: 'uint8array' }))
    expect(zipBytes.readUInt16LE(8)).toBe(8)
    // Offset 30 + 'manifest.json'.length (13) = 43 is the first byte of the raw DEFLATE stream.
    // Setting BTYPE=11 (bits 1-2) forces an invalid DEFLATE block header error.
    zipBytes[43] |= 0x06
    const corruptZipPath = path.join(tempRootPath(), 'corrupt-deflate.zip')
    fs.writeFileSync(corruptZipPath, zipBytes)

    await expect(restoreBackup(`file://${corruptZipPath}`, jest.fn())).rejects.toThrow(
        'Failed to decompress backup entry'
    )
    expect(mockFsStats.closedHandles).toBe(mockFsStats.openHandles)
    expect(fs.existsSync(path.join(docDirPath(), '.restore'))).toBe(false)
})
