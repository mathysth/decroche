import type { ModuleMigration } from '../../../sdk/server.js';

import { competitorsToRecords } from './migrate-competitors.js';
import { refusalsToRecords } from './migrate-refusals.js';
import { contractsToRecords } from './migrate-contracts.js';
import { documentsToFiles } from './migrate-documents.js';
import { inboxToCore } from './migrate-inbox.js';

/** Aucune table ne se crée à la demande : les données de tous les modules écrits ici sont dans `builder_records` */
export const migrations: ModuleMigration[] = [
  `
  CREATE TABLE builder_apps (
    id TEXT PRIMARY KEY,
    -- Brouillon : chemin → contenu
    files TEXT NOT NULL CHECK (json_valid(files)),
    revision INTEGER NOT NULL DEFAULT 1,
    -- Version en ligne ; NULL : jamais mis en ligne
    live_version INTEGER,
    -- Droits et sites acceptés par un administrateur
    granted TEXT NOT NULL DEFAULT '{"permissions":[],"hosts":[]}' CHECK (json_valid(granted)),
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE builder_versions (
    app_id TEXT NOT NULL REFERENCES builder_apps(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    files TEXT NOT NULL CHECK (json_valid(files)),
    -- Compilé à la mise en ligne : rien ne se recompile quand quelqu'un ouvre le module
    built TEXT NOT NULL CHECK (json_valid(built)),
    note TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (app_id, version)
  ) WITHOUT ROWID;

  CREATE TABLE builder_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id TEXT NOT NULL REFERENCES builder_apps(id) ON DELETE CASCADE,
    collection TEXT NOT NULL,
    -- Le client dont parle la donnée : un commercial ne lit que celles de ses clients
    lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
    data TEXT NOT NULL CHECK (json_valid(data)),
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_builder_records_app ON builder_records(app_id, collection, id);
  CREATE INDEX idx_builder_records_lead ON builder_records(lead_id);
  CREATE INDEX idx_builder_records_author ON builder_records(created_by);

  CREATE TABLE builder_secrets (
    app_id TEXT NOT NULL REFERENCES builder_apps(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    sealed TEXT NOT NULL,
    PRIMARY KEY (app_id, name)
  ) WITHOUT ROWID;

  CREATE TABLE builder_turns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id TEXT NOT NULL REFERENCES builder_apps(id) ON DELETE CASCADE,
    request TEXT NOT NULL,
    repair INTEGER NOT NULL DEFAULT 0,
    answer TEXT NOT NULL DEFAULT '',
    steps TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(steps)),
    -- Fichiers d'avant la demande : pour revenir en arrière
    before TEXT NOT NULL CHECK (json_valid(before)),
    state TEXT NOT NULL DEFAULT 'running',
    error TEXT,
    cost_usd REAL NOT NULL DEFAULT 0,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_builder_turns_app ON builder_turns(app_id, id);
  CREATE INDEX idx_builder_turns_user ON builder_turns(user_id);

  CREATE TABLE builder_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id TEXT NOT NULL REFERENCES builder_apps(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    level TEXT NOT NULL,
    text TEXT NOT NULL
  );
  CREATE INDEX idx_builder_logs_app ON builder_logs(app_id, id);
  `,
  /*
   * Dépenses et Appels passés deviennent des modules comme les autres (modules/). Les dépenses rejoignent `builder_records` ;
   * leur ancienne table reste telle quelle, pour revenir en arrière. Le menu garde leurs pages là où on les a rangées.
   */
  `
  ALTER TABLE builder_apps ADD COLUMN shipped_hash TEXT;

  INSERT INTO builder_apps (id, files, created_at, updated_at)
    SELECT 'expenses', '{}', strftime('%Y-%m-%dT%H:%M:%fZ'), strftime('%Y-%m-%dT%H:%M:%fZ')
    WHERE EXISTS (SELECT 1 FROM business_expenses)
      AND NOT EXISTS (SELECT 1 FROM builder_apps WHERE id = 'expenses');
  INSERT INTO builder_records (app_id, collection, data, created_at, updated_at)
    SELECT 'expenses', 'expenses',
      json_object('name', name, 'amountCents', amount_cents, 'frequency', frequency, 'startsOn', starts_on,
        'endsOn', ends_on, 'included', json(CASE included WHEN 1 THEN 'true' ELSE 'false' END)),
      strftime('%Y-%m-%dT%H:%M:%fZ'), strftime('%Y-%m-%dT%H:%M:%fZ')
    FROM business_expenses ORDER BY id;

  UPDATE settings SET value =
      replace(replace(value, '"sales.expenses"', '"m.expenses"'), '"sales.calls"', '"m.call-stats"')
    WHERE key = 'layout' OR key LIKE 'layout.user.%';
  `,
  competitorsToRecords,
  // Une donnée qui parle d'une vente s'efface avec elle, module éteint compris
  `
  ALTER TABLE builder_records ADD COLUMN sale_id INTEGER REFERENCES sales(id) ON DELETE CASCADE;
  CREATE INDEX idx_builder_records_sale ON builder_records(sale_id);
  `,
  documentsToFiles,
  contractsToRecords,
  refusalsToRecords,
  inboxToCore,
  // What the AI asked before going on
  `
  ALTER TABLE builder_turns ADD COLUMN questions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(questions));
  `,
];
