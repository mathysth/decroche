/**
 * « E-mails » devient un module comme les autres (modules/inbox). Les expéditeurs dont chacun veut voir les images passent au
 * core (`mail_images`) ; l'ancienne table reste telle quelle, pour revenir en arrière. Dans le menu, la page change
 * d'adresse et garde sa place.
 */
import type { DatabaseSync } from 'node:sqlite';

import { menuRenamed } from './migrate-documents.js';

export function inboxToCore(database: DatabaseSync): void {
  // Une base neuve n'a jamais eu l'ancien module
  if (database.prepare("SELECT 1 FROM sqlite_master WHERE name = 'inbox_images'").get())
    database.exec(`
      INSERT OR IGNORE INTO mail_images (user_id, address, created_at)
        SELECT user_id, address, created_at FROM inbox_images`);
  const save = database.prepare('UPDATE settings SET value = ? WHERE key = ?');
  const layouts = database
    .prepare(
      "SELECT key, value FROM settings WHERE (key = 'layout' OR key LIKE 'layout.user.%') AND json_valid(value)",
    )
    .all() as { key: string; value: string }[];
  for (const { key, value } of layouts) {
    const next = JSON.stringify(menuRenamed(JSON.parse(value), 'inbox', 'm.inbox'));
    if (next !== value) save.run(next, key);
  }
}
