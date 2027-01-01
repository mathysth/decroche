/** Modules written in the application, their versions, secrets and log */
import {
  ConflictError,
  currentUserId,
  db,
  NotFoundError,
  nowIso,
  openSecret,
  sealSecret,
  transaction,
  type AppCode,
} from '../../../sdk/server.js';

import {
  NOTHING,
  type AppFiles,
  type AppGrant,
  type AppManifest,
  type AppVersion,
  type LogLine,
} from '../shared/app.js';
import type { Wiring } from './runtime.js';

/** What a publishing keeps, ready to serve */
export interface Built {
  manifest: AppManifest;
  code: AppCode;
  server: string | null;
  wiring: Wiring | null;
}
export interface AppRow {
  id: string;
  files: AppFiles;
  revision: number;
  liveVersion: number | null;
  granted: AppGrant;
  /** Fingerprint of the version shipped with Décroche that we installed; null: made here */
  shippedHash: string | null;
}
interface RawRow {
  id: string;
  files: string;
  revision: number;
  live_version: number | null;
  granted: string;
  shipped_hash: string | null;
}
const toApp = (row: RawRow): AppRow => ({
  id: row.id,
  files: JSON.parse(row.files) as AppFiles,
  revision: row.revision,
  liveVersion: row.live_version,
  granted: { ...NOTHING, ...(JSON.parse(row.granted) as Partial<AppGrant>) },
  shippedHash: row.shipped_hash,
});

export const listApps = (): AppRow[] =>
  (db().prepare('SELECT * FROM builder_apps ORDER BY created_at').all() as unknown as RawRow[]).map(
    toApp,
  );
export function findApp(id: string): AppRow | null {
  const row = db().prepare('SELECT * FROM builder_apps WHERE id = ?').get(id);
  return row ? toApp(row as unknown as RawRow) : null;
}
export function getApp(id: string): AppRow {
  const app = findApp(id);
  if (!app) throw new NotFoundError('Module not found');
  return app;
}

export function insertApp(id: string, files: AppFiles): void {
  const now = nowIso();
  db()
    .prepare(
      'INSERT INTO builder_apps (id, files, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(id, JSON.stringify(files), currentUserId(), now, now);
}

/** `revision`: the one that was read. Another person, or the AI, has written since: refused rather than lost. */
export function saveFiles(id: string, files: AppFiles, revision: number): number {
  const { changes } = db()
    .prepare(
      'UPDATE builder_apps SET files = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?',
    )
    .run(JSON.stringify(files), nowIso(), id, revision);
  if (!changes) {
    getApp(id);
    throw new ConflictError(
      'This module has changed in the meantime. Reload the page to start again from the latest version.',
    );
  }
  return revision + 1;
}

export function saveGrant(id: string, granted: AppGrant): void {
  db().prepare('UPDATE builder_apps SET granted = ? WHERE id = ?').run(JSON.stringify(granted), id);
}

export function saveShippedHash(id: string, hash: string): void {
  db().prepare('UPDATE builder_apps SET shipped_hash = ? WHERE id = ?').run(hash, id);
}

export function removeApp(id: string): void {
  getApp(id);
  transaction(() => {
    db().prepare('DELETE FROM builder_apps WHERE id = ?').run(id);
    // Another module with the same name, later, does not get the consent given to this one
    for (const other of listApps())
      if (other.granted.reads.includes(id))
        saveGrant(other.id, {
          ...other.granted,
          reads: other.granted.reads.filter((read) => read !== id),
        });
  });
}

/* ---- Versions ------------------------------------------------------------------------------------------------------- */

export function publish(id: string, files: AppFiles, built: Built, note: string): number {
  return transaction(() => {
    const { last } = db()
      .prepare('SELECT COALESCE(MAX(version), 0) AS last FROM builder_versions WHERE app_id = ?')
      .get(id) as { last: number };
    const version = last + 1;
    db()
      .prepare(
        'INSERT INTO builder_versions (app_id, version, files, built, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        id,
        version,
        JSON.stringify(files),
        JSON.stringify(built),
        note,
        currentUserId(),
        nowIso(),
      );
    db().prepare('UPDATE builder_apps SET live_version = ? WHERE id = ?').run(version, id);
    return version;
  });
}

/** The same files, prepared again */
export function replaceBuilt(id: string, version: number, built: Built): void {
  db()
    .prepare('UPDATE builder_versions SET built = ? WHERE app_id = ? AND version = ?')
    .run(JSON.stringify(built), id, version);
}

const versionRow = (id: string, version: number) =>
  db()
    .prepare('SELECT files, built FROM builder_versions WHERE app_id = ? AND version = ?')
    .get(id, version) as { files: string; built: string } | undefined;

export function builtVersion(id: string, version: number): Built | null {
  const row = versionRow(id, version);
  if (!row) return null;
  const built = JSON.parse(row.built) as Built;
  // Published before a module could read another's data
  built.manifest.reads ??= [];
  built.manifest.clientFields ??= [];
  built.manifest.collections ??= {};
  return built;
}
export function versionFiles(id: string, version: number): AppFiles {
  const row = versionRow(id, version);
  if (!row) throw new NotFoundError('Version not found');
  return JSON.parse(row.files) as AppFiles;
}
export const listVersions = (id: string): AppVersion[] =>
  (
    db()
      .prepare(
        `SELECT v.version, v.note, u.name AS by, v.created_at AS at, v.version = a.live_version AS live
         FROM builder_versions v JOIN builder_apps a ON a.id = v.app_id LEFT JOIN users u ON u.id = v.created_by
         WHERE v.app_id = ? ORDER BY v.version DESC`,
      )
      .all(id) as unknown as (Omit<AppVersion, 'live'> & { live: number })[]
  ).map((row) => ({ ...row, live: row.live === 1 }));

/* ---- Secrets --------------------------------------------------------------------------------------------------------- */

export const secretNames = (id: string): Set<string> =>
  new Set(
    (
      db().prepare('SELECT name FROM builder_secrets WHERE app_id = ?').all(id) as {
        name: string;
      }[]
    ).map(({ name }) => name),
  );
/** Null: never given, or to be retyped because the server's key changed */
export function readSecret(id: string, name: string): string | null {
  const row = db()
    .prepare('SELECT sealed FROM builder_secrets WHERE app_id = ? AND name = ?')
    .get(id, name) as { sealed: string } | undefined;
  return row ? openSecret(row.sealed) : null;
}
export function saveSecret(id: string, name: string, value: string): void {
  if (!value) {
    db().prepare('DELETE FROM builder_secrets WHERE app_id = ? AND name = ?').run(id, name);
    return;
  }
  db()
    .prepare(
      `INSERT INTO builder_secrets (app_id, name, sealed) VALUES (?, ?, ?)
       ON CONFLICT (app_id, name) DO UPDATE SET sealed = excluded.sealed`,
    )
    .run(id, name, sealSecret(value));
}

/* ---- server.js log -------------------------------------------------------------------------------------------------------- */

const KEPT = 200;
export function writeLog(id: string, level: LogLine['level'], text: string): void {
  // A job can finish after the module is deleted
  if (!findApp(id)) return;
  db()
    .prepare('INSERT INTO builder_logs (app_id, at, level, text) VALUES (?, ?, ?, ?)')
    .run(id, nowIso(), level, text.slice(0, 2_000));
  db()
    .prepare(
      `DELETE FROM builder_logs WHERE app_id = ? AND id <= (
         SELECT id FROM builder_logs WHERE app_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?)`,
    )
    .run(id, id, KEPT);
}
export const readLogs = (id: string): LogLine[] =>
  db()
    .prepare('SELECT id, at, level, text FROM builder_logs WHERE app_id = ? ORDER BY id DESC')
    .all(id) as unknown as LogLine[];
