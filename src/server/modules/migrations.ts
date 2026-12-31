/**
 * Tables des modules : jouées après celles du noyau, à l'ouverture de la base et après une restauration. Un module éteint
 * garde ses tables à jour, pour se rallumer sans surprise.
 */
import type { DatabaseSync } from 'node:sqlite';

import { registeredModules } from './registered.js';

export function migrateModules(database: DatabaseSync): void {
  const applied = database.prepare(
    'SELECT COALESCE(MAX(version), 0) AS version FROM module_migrations WHERE module_id = ?',
  );
  const save = database.prepare(
    'INSERT INTO module_migrations (module_id, version, applied_at) VALUES (?, ?, ?)',
  );
  for (const { manifest, migrations = [] } of registeredModules()) {
    const { version: done } = applied.get(manifest.id) as { version: number };
    for (const [index, migration] of migrations.entries()) {
      const version = index + 1;
      if (version <= done) continue;
      database.exec('BEGIN');
      try {
        if (typeof migration === 'string') database.exec(migration);
        else migration(database);
        save.run(manifest.id, version, new Date().toISOString());
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw new Error(`Module « ${manifest.id} », étape ${version} : ${String(error)}`, {
          cause: error,
        });
      }
    }
  }
}
