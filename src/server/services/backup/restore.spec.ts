/** Restoring a backup on a real throwaway database */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { count, eq } from 'drizzle-orm';
import { beforeEach, expect, it, vi } from 'vitest';

import { config } from '../../config.js';
import { excluded } from '../../db/functions.js';
import { db, dbPath } from '../../db/index.js';
import { meta, sessions, users } from '../../db/schema/index.js';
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
    .insert(meta)
    .values({ key: 'note', value })
    .onConflictDoUpdate({ target: meta.key, set: { value: excluded(meta.value) } })
    .run();
const note = () => db().select().from(meta).where(eq(meta.key, 'note')).get()!.value;
const openSessions = () => db().select({ n: count() }).from(sessions).get()!.n;

beforeEach(() => {
  const now = new Date().toISOString();
  db().delete(sessions).run();
  db().delete(users).run();
  db()
    .insert(users)
    .values({
      id: 1,
      name: 'A',
      email: 'a@exemple.fr',
      password_hash: 'x',
      role: 'admin',
      created_at: now,
      updated_at: now,
    })
    .run();
  db()
    .insert(sessions)
    .values({
      token_hash: 'h',
      user_id: 1,
      created_at: now,
      last_seen_at: now,
      expires_at: '2099-01-01T00:00:00.000Z',
    })
    .run();
  setNote('avant');
});

it('replaces the database, closes the sessions, and keeps a way back', () => {
  const old = join(backupsDir(), createBackup('manuelle'));
  setNote('after');
  const safety = restoreFrom(old);
  expect(note()).toBe('avant');
  expect(openSessions()).toBe(0);
  putBack(safety);
  expect(note()).toBe('after');
  expect(openSessions()).toBe(1);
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
  expect(openSessions()).toBe(1);
  expect(dbPath()).toContain(config.dataDir);
});

it('makes at most one automatic backup a day', () => {
  const now = new Date();
  expect(backUpOncePerDay(now)).not.toBeNull();
  expect(backUpOncePerDay(now)).toBeNull();
  expect(listBackups().filter(({ name }) => name.endsWith('-auto.sqlite'))).toHaveLength(1);
});
