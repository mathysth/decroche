/** Modules written in the application, their versions, secrets and log */
import { and, desc, eq, lte, max, sql } from 'drizzle-orm';

import { excluded, users } from '../../../sdk/database.js';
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
import { builderApps, builderLogs, builderSecrets, builderVersions } from './schema.js';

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
const toApp = (row: typeof builderApps.$inferSelect): AppRow => ({
  id: row.id,
  files: JSON.parse(row.files) as AppFiles,
  revision: row.revision,
  liveVersion: row.live_version,
  granted: { ...NOTHING, ...(JSON.parse(row.granted) as Partial<AppGrant>) },
  shippedHash: row.shipped_hash,
});

export const listApps = (): AppRow[] =>
  db().select().from(builderApps).orderBy(builderApps.created_at).all().map(toApp);
export function findApp(id: string): AppRow | null {
  const row = db().select().from(builderApps).where(eq(builderApps.id, id)).get();
  return row ? toApp(row) : null;
}
export function getApp(id: string): AppRow {
  const app = findApp(id);
  if (!app) throw new NotFoundError('Module not found');
  return app;
}

export function insertApp(id: string, files: AppFiles): void {
  const now = nowIso();
  db()
    .insert(builderApps)
    .values({
      id,
      files: JSON.stringify(files),
      created_by: currentUserId(),
      created_at: now,
      updated_at: now,
    })
    .run();
}

/** `revision`: the one that was read. Another person, or the AI, has written since: refused rather than lost. */
export function saveFiles(id: string, files: AppFiles, revision: number): number {
  const { changes } = db()
    .update(builderApps)
    .set({
      files: JSON.stringify(files),
      revision: sql`${builderApps.revision} + 1`,
      updated_at: nowIso(),
    })
    .where(and(eq(builderApps.id, id), eq(builderApps.revision, revision)))
    .run();
  if (!changes) {
    getApp(id);
    throw new ConflictError(
      'This module has changed in the meantime. Reload the page to start again from the latest version.',
    );
  }
  return revision + 1;
}

const updateApp = (id: string, values: Partial<typeof builderApps.$inferInsert>) =>
  db().update(builderApps).set(values).where(eq(builderApps.id, id)).run();

export function saveGrant(id: string, granted: AppGrant): void {
  updateApp(id, { granted: JSON.stringify(granted) });
}

export function saveShippedHash(id: string, hash: string): void {
  updateApp(id, { shipped_hash: hash });
}

export function removeApp(id: string): void {
  getApp(id);
  transaction(() => {
    db().delete(builderApps).where(eq(builderApps.id, id)).run();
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
    const last = db()
      .select({ version: max(builderVersions.version) })
      .from(builderVersions)
      .where(eq(builderVersions.app_id, id))
      .get()?.version;
    const version = (last ?? 0) + 1;
    db()
      .insert(builderVersions)
      .values({
        app_id: id,
        version,
        files: JSON.stringify(files),
        built: JSON.stringify(built),
        note,
        created_by: currentUserId(),
        created_at: nowIso(),
      })
      .run();
    updateApp(id, { live_version: version });
    return version;
  });
}

const versionIs = (id: string, version: number) =>
  and(eq(builderVersions.app_id, id), eq(builderVersions.version, version));

/** The same files, prepared again */
export function replaceBuilt(id: string, version: number, built: Built): void {
  db()
    .update(builderVersions)
    .set({ built: JSON.stringify(built) })
    .where(versionIs(id, version))
    .run();
}

const versionRow = (id: string, version: number) =>
  db()
    .select({ files: builderVersions.files, built: builderVersions.built })
    .from(builderVersions)
    .where(versionIs(id, version))
    .get();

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
  db()
    .select({
      version: builderVersions.version,
      note: builderVersions.note,
      by: users.name,
      at: builderVersions.created_at,
      live: builderApps.live_version,
    })
    .from(builderVersions)
    .innerJoin(builderApps, eq(builderApps.id, builderVersions.app_id))
    .leftJoin(users, eq(users.id, builderVersions.created_by))
    .where(eq(builderVersions.app_id, id))
    .orderBy(desc(builderVersions.version))
    .all()
    .map((row) => ({ ...row, live: row.version === row.live }));

/* ---- Secrets --------------------------------------------------------------------------------------------------------- */

export const secretNames = (id: string): Set<string> =>
  new Set(
    db()
      .select({ name: builderSecrets.name })
      .from(builderSecrets)
      .where(eq(builderSecrets.app_id, id))
      .all()
      .map(({ name }) => name),
  );
const secretIs = (id: string, name: string) =>
  and(eq(builderSecrets.app_id, id), eq(builderSecrets.name, name));
/** Null: never given, or to be retyped because the server's key changed */
export function readSecret(id: string, name: string): string | null {
  const row = db()
    .select({ sealed: builderSecrets.sealed })
    .from(builderSecrets)
    .where(secretIs(id, name))
    .get();
  return row ? openSecret(row.sealed) : null;
}
export function saveSecret(id: string, name: string, value: string): void {
  if (!value) {
    db().delete(builderSecrets).where(secretIs(id, name)).run();
    return;
  }
  db()
    .insert(builderSecrets)
    .values({ app_id: id, name, sealed: sealSecret(value) })
    .onConflictDoUpdate({
      target: [builderSecrets.app_id, builderSecrets.name],
      set: { sealed: excluded(builderSecrets.sealed) },
    })
    .run();
}

/* ---- server.js log -------------------------------------------------------------------------------------------------------- */

const KEPT = 200;
export function writeLog(id: string, level: LogLine['level'], text: string): void {
  // A job can finish after the module is deleted
  if (!findApp(id)) return;
  db()
    .insert(builderLogs)
    .values({ app_id: id, at: nowIso(), level, text: text.slice(0, 2_000) })
    .run();
  const newestDropped = db()
    .select({ id: builderLogs.id })
    .from(builderLogs)
    .where(eq(builderLogs.app_id, id))
    .orderBy(desc(builderLogs.id))
    .limit(1)
    .offset(KEPT);
  db()
    .delete(builderLogs)
    .where(and(eq(builderLogs.app_id, id), lte(builderLogs.id, newestDropped)))
    .run();
}
export const readLogs = (id: string): LogLine[] =>
  db()
    .select({
      id: builderLogs.id,
      at: builderLogs.at,
      level: builderLogs.level,
      text: builderLogs.text,
    })
    .from(builderLogs)
    .where(eq(builderLogs.app_id, id))
    .orderBy(desc(builderLogs.id))
    .all();
