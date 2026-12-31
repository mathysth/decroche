import type { ModuleMigration } from '../../../sdk/server.js';

/**
 * Trois tables pour tous les modules faits dans l'interface : aucune ne se crée à la demande. Un client et une personne
 * sont à part (`custom_links`) : la base suit ainsi leurs suppressions, et les droits se lisent dans une seule colonne.
 */
export const migrations: ModuleMigration[] = [
  `
  CREATE TABLE custom_modules (
    id TEXT PRIMARY KEY,
    definition TEXT NOT NULL CHECK (json_valid(definition)),
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE custom_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module_id TEXT NOT NULL REFERENCES custom_modules(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    -- Valeurs par champ, vérifiées à l'écriture par la définition du module
    data TEXT NOT NULL CHECK (json_valid(data)),
    -- Ce qu'on y cherche, sans accents ni majuscules
    search TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX idx_custom_entries_module ON custom_entries(module_id, deleted_at, id);
  CREATE INDEX idx_custom_entries_updated ON custom_entries(module_id, deleted_at, updated_at);
  CREATE INDEX idx_custom_entries_author ON custom_entries(created_by);

  CREATE TABLE custom_links (
    entry_id INTEGER NOT NULL REFERENCES custom_entries(id) ON DELETE CASCADE,
    field_id TEXT NOT NULL,
    -- Client effacé pour de bon : la ligne reste, vide, et son entrée ne se montre plus qu'à un administrateur
    lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (entry_id, field_id),
    CHECK (lead_id IS NULL OR user_id IS NULL)
  ) WITHOUT ROWID;
  CREATE INDEX idx_custom_links_lead ON custom_links(lead_id) WHERE lead_id IS NOT NULL;
  CREATE INDEX idx_custom_links_user ON custom_links(user_id) WHERE user_id IS NOT NULL;
  `,
];
