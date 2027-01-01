/**
 * “Emails” becomes a module like any other (modules/inbox). The senders whose images each person wants to see move to
 * the core (`mail_images`); the old table stays as it is, so we can go back. In the menu, the page changes address and
 * keeps its place.
 */
import type { DatabaseSync } from 'node:sqlite';

import { menuRenamed } from './migrate-documents.js';

export function inboxToCore(database: DatabaseSync): void {
  // A fresh database never had the old module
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
