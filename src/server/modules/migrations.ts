/**
 * Steps of modules, when the database opens and after a restore. A turned-off module keeps its tables up to date, to turn
 * back on without surprises.
 */
import type { DatabaseSync } from 'node:sqlite';

import { registeredModules } from './registered.js';

/**
 * For a module that is no longer on by default: where it is already in use, it stays on. Run like a migration. A new
 * database has no account yet; what an administrator chose does not move.
 */
export const keepEnabled =
  (id: string) =>
  (database: DatabaseSync): void => {
    const used = database
      .prepare('SELECT EXISTS (SELECT 1 FROM users) OR EXISTS (SELECT 1 FROM leads) AS used')
      .get() as { used: number };
    if (!used.used) return;
    database
      .prepare(
        "INSERT INTO modules (id, source, enabled, updated_at) VALUES (?, 'code', 1, ?) ON CONFLICT (id) DO NOTHING",
      )
      .run(id, new Date().toISOString());
  };

/**
 * Twice per opening: what modules did before Drizzle builds tables that the generated migrations start from; their other
 * steps come last, and find the tables described in their `schema.ts`.
 */
export function migrateModules(database: DatabaseSync, when: 'before' | 'after'): void {
  const applied = database.prepare(
    'SELECT COALESCE(MAX(version), 0) AS version FROM module_migrations WHERE module_id = ?',
  );
  const save = database.prepare(
    'INSERT INTO module_migrations (module_id, version, applied_at) VALUES (?, ?, ?)',
  );
  for (const { manifest, migrations = [], stepsBeforeDrizzle = 0 } of registeredModules()) {
    const { version: done } = applied.get(manifest.id) as { version: number };
    for (const [index, migration] of migrations.entries()) {
      const version = index + 1;
      if (version <= done || (when === 'before') !== version <= stepsBeforeDrizzle) continue;
      database.exec('BEGIN');
      try {
        if (typeof migration === 'string') database.exec(migration);
        else migration(database);
        save.run(manifest.id, version, new Date().toISOString());
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw new Error(`Module “${manifest.id}”, step ${version}: ${String(error)}`, {
          cause: error,
        });
      }
    }
  }
}
