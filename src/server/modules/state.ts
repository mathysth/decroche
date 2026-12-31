/** Modules allumés, modules distants et leurs secrets : table `modules`. Lue une fois par base ouverte. */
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
  /** Droits acceptés par un administrateur */
  permissions_json: string | null;
}

/** Une restauration rouvre une autre base : ce qui était lu de l'ancienne ne vaut plus */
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

/** Un module écrit dans l'application qu'on supprime : son choix allumé ou éteint et ses échéanciers partent avec */
export function forgetModule(id: string): void {
  db().prepare("DELETE FROM modules WHERE id = ? AND source = 'code'").run(id);
  db().prepare('DELETE FROM sale_plans WHERE module_id = ?').run(id);
  changed();
}

export function deleteRemote(id: string): void {
  db().prepare("DELETE FROM modules WHERE id = ? AND source = 'remote'").run(id);
  changed();
}
