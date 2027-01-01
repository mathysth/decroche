/** Turned-on modules, remote modules and their secrets: `modules` table. Read once per open database. */
import { db, nowIso } from '../db/index.js';
import type { DatabaseSync } from 'node:sqlite';

import type { ModuleManifest, ModulePermission } from '../../shared/modules.js';

export interface ModuleRow {
  id: string;
  source: 'code' | 'remote';
  enabled: number;
  url: string | null;
  secret: string | null;
  manifest_json: string | null;
  /** Permissions accepted by an administrator */
  permissions_json: string | null;
}

/** A restore reopens another database: what was read from the old one no longer holds */
const cache = new WeakMap<DatabaseSync, Map<string, ModuleRow>>();

export function moduleRows(): ReadonlyMap<string, ModuleRow> {
  const database = db();
  let rows = cache.get(database);
  if (!rows) {
    const all = database.prepare('SELECT * FROM modules').all() as unknown as ModuleRow[];
    rows = new Map(all.map((row) => [row.id, row]));
    cache.set(database, rows);
  }
  return rows;
}

function changed(): void {
  cache.delete(db());
}

export function saveEnabled(id: string, enabled: boolean): void {
  db()
    .prepare(
      `INSERT INTO modules (id, source, enabled, updated_at) VALUES (?, 'code', ?, ?)
       ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`,
    )
    .run(id, enabled ? 1 : 0, nowIso());
  changed();
}

export function saveRemote(input: {
  url: string;
  secret: string;
  manifest: ModuleManifest;
  permissions: readonly ModulePermission[];
}): void {
  db()
    .prepare(
      `INSERT INTO modules (id, source, enabled, url, secret, manifest_json, permissions_json, updated_at)
       VALUES (?, 'remote', 0, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.manifest.id,
      input.url,
      input.secret,
      JSON.stringify(input.manifest),
      JSON.stringify(input.permissions),
      nowIso(),
    );
  changed();
}

export function updateRemote(
  id: string,
  fields: { manifest?: ModuleManifest; permissions?: readonly ModulePermission[]; secret?: string },
): void {
  db()
    .prepare(
      `UPDATE modules SET manifest_json = COALESCE(?, manifest_json), permissions_json = COALESCE(?, permissions_json),
         secret = COALESCE(?, secret), updated_at = ? WHERE id = ? AND source = 'remote'`,
    )
    .run(
      fields.manifest ? JSON.stringify(fields.manifest) : null,
      fields.permissions ? JSON.stringify(fields.permissions) : null,
      fields.secret ?? null,
      nowIso(),
      id,
    );
  changed();
}

/** A module written in the application that gets deleted: its on or off choice and its payment schedules go with it */
export function forgetModule(id: string): void {
  db().prepare("DELETE FROM modules WHERE id = ? AND source = 'code'").run(id);
  db().prepare('DELETE FROM sale_plans WHERE module_id = ?').run(id);
  changed();
}

export function deleteRemote(id: string): void {
  db().prepare("DELETE FROM modules WHERE id = ? AND source = 'remote'").run(id);
  changed();
}
