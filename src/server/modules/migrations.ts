/**
 * Tables des modules : jouées après celles du noyau, à l'ouverture de la base et après une restauration. Un module éteint
 * garde ses tables à jour, pour se rallumer sans surprise.
 */
import type { DatabaseSync } from 'node:sqlite';

import { registeredModules } from './registered.js';

/**
 * Pour un module qui n'est plus allumé d'office : là où l'on s'en sert déjà, il le reste. À jouer comme une migration. Une
 * base neuve n'a encore aucun compte ; ce qu'un administrateur a choisi ne bouge pas.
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
