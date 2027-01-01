/**
 * Database backups: consistent copy with VACUUM INTO, automatic once a day in DATA_DIR/backups (14 kept of each kind),
 * download and restore from the interface.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';

import type { BackupFile } from '../../../shared/types.js';
import { config } from '../../config.js';
import {
  closeDatabase,
  db,
  dbPath,
  isDecrocheDatabase,
  openDatabase,
  withDrizzle,
} from '../../db/index.js';
import { sessions } from '../../db/schema/index.js';
import { AUTO_LABEL, BACKUP_PREFIX, backupsToPrune, hasAutomaticBackup } from './prune.js';

export { KEEP_BACKUPS } from './prune.js';

const HOUR_MS = 60 * 60 * 1000;

export function backupsDir(): string {
  return join(config.dataDir, 'backups');
}

function stamp(date = new Date()): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

/** Consistent copy of the open database into `target` (which must not exist) */
export function snapshotTo(target: string): void {
  if (existsSync(target)) rmSync(target);
  db().$client.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
}

export function createBackup(label: string): string {
  mkdirSync(backupsDir(), { recursive: true });
  const name = `${BACKUP_PREFIX}${stamp()}-${label}.sqlite`;
  snapshotTo(join(backupsDir(), name));
  for (const old of backupsToPrune(readdirSync(backupsDir())))
    rmSync(join(backupsDir(), old), { force: true });
  return name;
}

export function listBackups(): BackupFile[] {
  if (!existsSync(backupsDir())) return [];
  return readdirSync(backupsDir())
    .filter((name) => name.startsWith(BACKUP_PREFIX) && name.endsWith('.sqlite'))
    .sort()
    .reverse()
    .map((name) => {
      const stats = statSync(join(backupsDir(), name));
      return { name, size: stats.size, createdAt: stats.mtime.toISOString() };
    });
}

/** Path of an existing backup (name checked: no “../”) */
export function backupPath(name: string): string | null {
  if (!/^decroche-[\w-]+\.sqlite$/.test(name)) return null;
  const path = join(backupsDir(), name);
  return existsSync(path) ? path : null;
}

export class InvalidBackupError extends Error {
  constructor() {
    super('This file isn’t a database from the prospecting tool (or it is damaged).');
    this.name = 'InvalidBackupError';
  }
}

function removeDatabaseFiles(path: string): void {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${path}${suffix}`, { force: true });
}

/** Puts `source` (same folder, closed) in place of the database and opens it */
function swapDatabase(source: string): void {
  closeDatabase();
  const target = dbPath();
  for (const suffix of ['-wal', '-shm']) rmSync(`${target}${suffix}`, { force: true });
  renameSync(source, target);
  db();
}

const incomingPath = () => `${dbPath()}.incoming`;

/** Copy of `uploaded` next to the database, migrated and with no open session: ready to take its place */
function prepareIncoming(uploaded: string): string {
  const incoming = incomingPath();
  removeDatabaseFiles(incoming);
  copyFileSync(uploaded, incoming);
  try {
    const database = openDatabase(incoming);
    try {
      // Otherwise an old cookie would reopen a session closed since, or that of a deleted account
      withDrizzle(database).delete(sessions).run();
      database.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } finally {
      database.close();
    }
  } catch (error) {
    console.error('[decroche] Restore refused', error);
    throw new InvalidBackupError();
  }
  return incoming;
}

/** Puts back the backup `name` as is, sessions included: the restore did not happen */
export function putBack(name: string): void {
  const incoming = incomingPath();
  removeDatabaseFiles(incoming);
  copyFileSync(join(backupsDir(), name), incoming);
  swapDatabase(incoming);
}

/**
 * Replaces the database with the `uploaded` file, backing up the current database first; returns the name of that
 * backup. Everything that can fail (damaged file, migration) happens on a copy, before touching the database; if the
 * new one still won't open, the old one comes back.
 */
export function restoreFrom(uploaded: string): string {
  if (!isDecrocheDatabase(uploaded)) throw new InvalidBackupError();
  try {
    const incoming = prepareIncoming(uploaded);
    const safety = createBackup('before-restore');
    try {
      swapDatabase(incoming);
    } catch (error) {
      putBack(safety);
      throw error;
    }
    return safety;
  } finally {
    removeDatabaseFiles(incomingPath());
  }
}

/** At most one per day: repeated restarts would push out the old ones */
export function backUpOncePerDay(now = new Date()): string | null {
  const names = existsSync(backupsDir()) ? readdirSync(backupsDir()) : [];
  return hasAutomaticBackup(names, now) ? null : createBackup(AUTO_LABEL);
}

export function startAutomaticBackups(log: (message: string) => void): void {
  const run = () => {
    try {
      const name = backUpOncePerDay();
      if (name) log(`Automatic backup: ${name}`);
    } catch (error) {
      log(`Automatic backup failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  run();
  // Every hour: the date changes while the server is running, and a failure is retried
  setInterval(run, HOUR_MS).unref();
}
