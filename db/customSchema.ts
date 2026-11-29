import type { SQLiteDatabase } from 'expo-sqlite'

import journal from './migrations/meta/_journal.json'

export const CHARACTER_FOLDERS_DDL = `
    CREATE TABLE IF NOT EXISTS character_folders (
        id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        name text NOT NULL,
        parent_id integer,
        is_pinned integer DEFAULT 0 NOT NULL
    );
`

export const CHARACTER_FOLDER_MEMBERS_DDL = `
    CREATE TABLE IF NOT EXISTS character_folder_members (
        character_id integer NOT NULL,
        folder_id integer NOT NULL,
        PRIMARY KEY(character_id, folder_id),
        FOREIGN KEY (character_id) REFERENCES characters(id) ON UPDATE no action ON DELETE cascade,
        FOREIGN KEY (folder_id) REFERENCES character_folders(id) ON UPDATE no action ON DELETE cascade
    );
    CREATE UNIQUE INDEX IF NOT EXISTS character_folder_members_character_id_unique ON character_folder_members (character_id);
`

export const ADD_CHARACTERS_IS_PINNED_SQL =
    'ALTER TABLE characters ADD COLUMN is_pinned integer DEFAULT 0 NOT NULL;'

export const ADD_CHARACTER_FOLDERS_IS_PINNED_SQL =
    'ALTER TABLE character_folders ADD COLUMN is_pinned integer DEFAULT 0 NOT NULL;'

const LATEST_MIGRATION_WHEN = Math.max(0, ...journal.entries.map((entry) => entry.when))

type ColumnInfo = { name: string }

export type SyncSchemaDatabase = Pick<SQLiteDatabase, 'execSync' | 'getAllSync' | 'getFirstSync'>
export type AsyncSchemaDatabase = Pick<SQLiteDatabase, 'execAsync' | 'getAllAsync'>

export const ensureCustomSchemaSync = (database: SyncSchemaDatabase) => {
    database.execSync(CHARACTER_FOLDERS_DDL)
    const folderCols = database.getAllSync<ColumnInfo>('PRAGMA table_info(character_folders);')
    if (folderCols.length > 0 && !folderCols.some((col) => col.name === 'is_pinned')) {
        database.execSync(ADD_CHARACTER_FOLDERS_IS_PINNED_SQL)
    }

    database.execSync(CHARACTER_FOLDER_MEMBERS_DDL)

    const characterCols = database.getAllSync<ColumnInfo>('PRAGMA table_info(characters);')
    if (characterCols.length > 0 && !characterCols.some((col) => col.name === 'is_pinned')) {
        database.execSync(ADD_CHARACTERS_IS_PINNED_SQL)
    }
}

export const ensureCustomSchemaAsync = async (database: AsyncSchemaDatabase) => {
    await database.execAsync(CHARACTER_FOLDERS_DDL)
    const folderCols = await database.getAllAsync<ColumnInfo>('PRAGMA table_info(character_folders);')
    if (folderCols.length > 0 && !folderCols.some((col) => col.name === 'is_pinned')) {
        await database.execAsync(ADD_CHARACTER_FOLDERS_IS_PINNED_SQL)
    }

    await database.execAsync(CHARACTER_FOLDER_MEMBERS_DDL)

    const characterCols = await database.getAllAsync<ColumnInfo>('PRAGMA table_info(characters);')
    if (characterCols.length > 0 && !characterCols.some((col) => col.name === 'is_pinned')) {
        await database.execAsync(ADD_CHARACTERS_IS_PINNED_SQL)
    }
}

/**
 * Ensures custom ChatterUIX tables and columns on database initialization once
 * Drizzle schema migrations are at the latest journal version, preventing
 * duplicate table/column errors before `useMigrations` runs on fresh installs.
 */
export const ensureCustomSchemaIfMigratedSync = (database: SyncSchemaDatabase) => {
    const migrationsTable = database.getFirstSync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations';"
    )
    if (!migrationsTable) return
    const latest = database.getFirstSync<{ timestamp: number | null }>(
        'SELECT MAX(created_at) AS timestamp FROM __drizzle_migrations;'
    )
    if ((latest?.timestamp ?? 0) >= LATEST_MIGRATION_WHEN) {
        ensureCustomSchemaSync(database)
    }
}
