/**
 * Documents becomes a module like any other (modules/documents): its files move to `module_files`. Their content does
 * not move, it keeps its key in storage. The old table stays as it is, so we can go back.
 */
import type { DatabaseSync } from 'node:sqlite';

/** A client's tab keeps its name; in the menu, the page changes address */
export function menuRenamed(value: unknown, from: string, to: string): unknown {
  if (value === from) return to;
  if (Array.isArray(value)) return value.map((item) => menuRenamed(item, from, to));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, part]) => [
      key,
      ['lead-tabs', 'label', 'id'].includes(key) ? part : menuRenamed(part, from, to),
    ]),
  );
}

export function documentsToFiles(database: DatabaseSync): void {
  // A fresh database never had the old module
  if (database.prepare("SELECT 1 FROM sqlite_master WHERE name = 'documents_files'").get())
    database.exec(`
      INSERT INTO module_files (module_id, lead_id, name, size, storage_key, added_at)
        SELECT 'documents', lead_id, name, size, storage_key, added_at FROM documents_files ORDER BY id`);
  const save = database.prepare('UPDATE settings SET value = ? WHERE key = ?');
  const layouts = database
    .prepare(
      "SELECT key, value FROM settings WHERE (key = 'layout' OR key LIKE 'layout.user.%') AND json_valid(value)",
    )
    .all() as { key: string; value: string }[];
  for (const { key, value } of layouts) {
    const next = JSON.stringify(menuRenamed(JSON.parse(value), 'documents', 'm.documents'));
    if (next !== value) save.run(next, key);
  }
}
