/** Turned-on modules, remote modules and their secrets: `modules` table. Read once per open database. */
import { and, eq } from 'drizzle-orm';

import type { ModuleManifest, ModulePermission } from '../../shared/modules.js';
import { excluded } from '../db/functions.js';
import { db, nowIso, type Database } from '../db/index.js';
import { modules, salePlans } from '../db/schema/index.js';

/** `permissions_json`: those accepted by an administrator */
export type ModuleRow = typeof modules.$inferSelect;

/** A restore reopens another database: what was read from the old one no longer holds */
const cache = new WeakMap<Database, Map<string, ModuleRow>>();

export function moduleRows(): ReadonlyMap<string, ModuleRow> {
  const database = db();
  let rows = cache.get(database);
  if (!rows) {
    const all = database.select().from(modules).all();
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
    .insert(modules)
    .values({ id, source: 'code', enabled: enabled ? 1 : 0, updated_at: nowIso() })
    .onConflictDoUpdate({
      target: modules.id,
      set: { enabled: excluded(modules.enabled), updated_at: excluded(modules.updated_at) },
    })
    .run();
  changed();
}

export function saveRemote(input: {
  url: string;
  secret: string;
  manifest: ModuleManifest;
  permissions: readonly ModulePermission[];
}): void {
  db()
    .insert(modules)
    .values({
      id: input.manifest.id,
      source: 'remote',
      enabled: 0,
      url: input.url,
      secret: input.secret,
      manifest_json: JSON.stringify(input.manifest),
      permissions_json: JSON.stringify(input.permissions),
      updated_at: nowIso(),
    })
    .run();
  changed();
}

export function updateRemote(
  id: string,
  fields: { manifest?: ModuleManifest; permissions?: readonly ModulePermission[]; secret?: string },
): void {
  // A field left undefined is not touched
  db()
    .update(modules)
    .set({
      manifest_json: fields.manifest && JSON.stringify(fields.manifest),
      permissions_json: fields.permissions && JSON.stringify(fields.permissions),
      secret: fields.secret,
      updated_at: nowIso(),
    })
    .where(and(eq(modules.id, id), eq(modules.source, 'remote')))
    .run();
  changed();
}

/** A module written in the application that gets deleted: its on or off choice and its payment schedules go with it */
export function forgetModule(id: string): void {
  db()
    .delete(modules)
    .where(and(eq(modules.id, id), eq(modules.source, 'code')))
    .run();
  db().delete(salePlans).where(eq(salePlans.module_id, id)).run();
  changed();
}

export function deleteRemote(id: string): void {
  db()
    .delete(modules)
    .where(and(eq(modules.id, id), eq(modules.source, 'remote')))
    .run();
  changed();
}
