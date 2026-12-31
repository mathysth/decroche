/** Restauration d'une sauvegarde sur une vraie base jetable */
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-restore-'));
});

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

it('remplace la base, ferme les sessions, et garde de quoi revenir', () => {
  const old = join(backupsDir(), createBackup('manuelle'));
  setNote('après');
  const safety = restoreFrom(old);
  expect(note()).toBe('avant');
  expect(sessions()).toBe(0);
  putBack(safety);
  expect(note()).toBe('après');
  expect(sessions()).toBe(1);
  expect(readdirSync(config.dataDir).filter((name) => name.includes('incoming'))).toEqual([]);
});

it('refuse un fichier abîmé sans toucher à la base', () => {
  const file = join(config.dataDir, 'faux.sqlite');
  writeFileSync(file, 'pas une base');
  expect(() => restoreFrom(file)).toThrow(InvalidBackupError);
  expect(note()).toBe('avant');
});

it('refuse une base qui ne se migre pas : l’outil reste utilisable', () => {
  const file = join(backupsDir(), createBackup('manuelle'));
  const broken = new DatabaseSync(file);
  // Une migration rejouée échoue : son index existe déjà
  broken.exec("DELETE FROM schema_migrations WHERE name = 'one-open-sequence'");
  broken.close();
  const quiet = vi.spyOn(console, 'error').mockReturnValue(undefined);
  expect(() => restoreFrom(file)).toThrow(InvalidBackupError);
  quiet.mockRestore();
  expect(note()).toBe('avant');
  expect(sessions()).toBe(1);
  expect(dbPath()).toContain(config.dataDir);
});

it('fait au plus une sauvegarde automatique par jour', () => {
  const now = new Date();
  expect(backUpOncePerDay(now)).not.toBeNull();
  expect(backUpOncePerDay(now)).toBeNull();
  expect(listBackups().filter(({ name }) => name.endsWith('-auto.sqlite'))).toHaveLength(1);
});
