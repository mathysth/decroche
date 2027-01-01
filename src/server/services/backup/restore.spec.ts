/** Restoring a backup on a real throwaway database */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { beforeEach, expect, it, vi } from 'vitest';

import { config } from '../../config.js';
import { db, dbPath } from '../../db/index.js';
import {
  backUpOncePerDay,
  backupsDir,
  createBackup,
  InvalidBackupError,
  listBackups,
  putBack,
  restoreFrom,
} from './index.js';

const setNote = (value: string) =>
  db()
    .prepare(
      "INSERT INTO meta (key, value) VALUES ('note', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    )
    .run(value);
const note = () =>
  (db().prepare("SELECT value FROM meta WHERE key = 'note'").get() as { value: string }).value;
const sessions = () =>
  (db().prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number }).n;

beforeEach(() => {
  const now = new Date().toISOString();
  db().exec('DELETE FROM sessions; DELETE FROM users;');
  db()
    .prepare(
      "INSERT INTO users (id, name, email, password_hash, role, active, created_at, updated_at) VALUES (1, 'A', 'a@exemple.fr', 'x', 'admin', 1, ?, ?)",
    )
    .run(now, now);
  db()
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at) VALUES ('h', 1, ?, ?, '2099-01-01T00:00:00.000Z')",
    )
    .run(now, now);
  setNote('avant');
});

it('replaces the database, closes the sessions, and keeps a way back', () => {
  const old = join(backupsDir(), createBackup('manuelle'));
  setNote('after');
  const safety = restoreFrom(old);
  expect(note()).toBe('avant');
  expect(sessions()).toBe(0);
  putBack(safety);
  expect(note()).toBe('after');
  expect(sessions()).toBe(1);
  expect(readdirSync(config.dataDir).filter((name) => name.includes('incoming'))).toEqual([]);
});

it('refuses a damaged file without touching the database', () => {
  const file = join(config.dataDir, 'faux.sqlite');
  writeFileSync(file, 'not a database');
  expect(() => restoreFrom(file)).toThrow(InvalidBackupError);
  expect(note()).toBe('avant');
});

it('refuses a database that can’t be migrated: the tool stays usable', () => {
  const file = join(backupsDir(), createBackup('manuelle'));
  const broken = new DatabaseSync(file);
  // A replayed migration fails: its index already exists
  broken.exec("DELETE FROM schema_migrations WHERE name = 'one-open-sequence'");
  broken.close();
  const quiet = vi.spyOn(console, 'error').mockReturnValue(undefined);
  expect(() => restoreFrom(file)).toThrow(InvalidBackupError);
  quiet.mockRestore();
  expect(note()).toBe('avant');
  expect(sessions()).toBe(1);
  expect(dbPath()).toContain(config.dataDir);
});

it('makes at most one automatic backup a day', () => {
  const now = new Date();
  expect(backUpOncePerDay(now)).not.toBeNull();
  expect(backUpOncePerDay(now)).toBeNull();
  expect(listBackups().filter(({ name }) => name.endsWith('-auto.sqlite'))).toHaveLength(1);
});
