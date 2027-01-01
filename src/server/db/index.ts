import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { simplifyText } from '../../shared/normalize.js';
import { config } from '../config.js';
import { migrateModules } from '../modules/migrations.js';
import { dropEventsSince, eventMark } from '../modules/queue.js';
import { APP_MARKER, LEGACY_APP_MARKER, MIGRATIONS } from './migrations.js';

export const DB_FILE_NAME = 'decroche.sqlite';

export function dbPath(): string {
  return join(config.dataDir, DB_FILE_NAME);
}

let current: DatabaseSync | null = null;

/** Open database (a single synchronous connection: the tool has only one user) */
export function db(): DatabaseSync {
  if (!current) current = openDatabase(dbPath());
  return current;
}

export function openDatabase(path: string): DatabaseSync {
  mkdirSync(config.dataDir, { recursive: true });
  const database = new DatabaseSync(path);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  // Sort and search ignoring accents and case; a number stays a number
  database.function('simplify', { deterministic: true }, (value) =>
    typeof value === 'string' ? simplifyText(value) || value.toLowerCase() : value,
  );
  migrate(database);
  migrateModules(database);
  return database;
}

/** Closes the database (before a restore); the next use reopens it */
export function closeDatabase(): void {
  if (current) {
    current.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    current.close();
    current = null;
  }
}

export function migrate(database: DatabaseSync): void {
  database.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)',
  );
  const applied = new Set(
    (database.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(
      (row) => row.version,
    ),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    database.exec('BEGIN');
    try {
      database.exec(migration.sql);
      migration.after?.(database);
      database
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(migration.version, migration.name, new Date().toISOString());
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
}

/** True if the file is a database of the prospecting tool (meta table marked) */
export function isDecrocheDatabase(path: string): boolean {
  let candidate: DatabaseSync | null = null;
  try {
    candidate = new DatabaseSync(path, { readOnly: true });
    const integrity = candidate.prepare('PRAGMA quick_check').get() as
      Record<string, unknown> | undefined;
    if (!integrity || Object.values(integrity)[0] !== 'ok') return false;
    const row = candidate.prepare("SELECT value FROM meta WHERE key = 'app'").get() as
      { value: string } | undefined;
    return row?.value === APP_MARKER || row?.value === LEGACY_APP_MARKER;
  } catch {
    return false;
  } finally {
    candidate?.close();
  }
}

let transactionDepth = 0;

/**
 * Runs fn in a transaction. A transaction inside another (e.g. stopping a sequence during an undoable action) becomes a
 * savepoint: SQLite refuses a nested BEGIN.
 */
export function transaction<T>(fn: () => T): T {
  const database = db();
  const savepoint = transactionDepth > 0 ? `sp_${transactionDepth}` : null;
  database.exec(savepoint ? `SAVEPOINT ${savepoint}` : 'BEGIN');
  transactionDepth += 1;
  const mark = eventMark();
  try {
    const result = fn();
    database.exec(savepoint ? `RELEASE ${savepoint}` : 'COMMIT');
    return result;
  } catch (error) {
    // What did not happen in the end is not announced to any module
    dropEventsSince(mark);
    database.exec(savepoint ? `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}` : 'ROLLBACK');
    throw error;
  } finally {
    transactionDepth -= 1;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
