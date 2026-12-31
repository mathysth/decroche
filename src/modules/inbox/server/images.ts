/** Les personnes dont on veut voir les images du web, compte par compte : demandé une fois, plus jamais */
import { currentUserId, db, nowIso, type ModuleMigration } from '../../../sdk/server.js';

export const migrations: ModuleMigration[] = [
  `CREATE TABLE inbox_images (
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     address TEXT NOT NULL,
     created_at TEXT NOT NULL,
     PRIMARY KEY (user_id, address)
   )`,
];

export const showsImages = (address: string): boolean =>
  !!db()
    .prepare('SELECT 1 FROM inbox_images WHERE user_id = ? AND address = ?')
    .get(currentUserId(), address);

export function setShowsImages(address: string, shown: boolean): void {
  if (shown)
    db()
      .prepare('INSERT OR IGNORE INTO inbox_images (user_id, address, created_at) VALUES (?, ?, ?)')
      .run(currentUserId(), address, nowIso());
  else
    db()
      .prepare('DELETE FROM inbox_images WHERE user_id = ? AND address = ?')
      .run(currentUserId(), address);
}
