/** Settings kept under a key, as text or JSON (settings table) */
import { db, nowIso } from './index.js';

export function readSetting(key: string): string | null {
  const row = db().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    { value: string } | undefined;
  return row?.value ?? null;
}

/** `null`: setting cleared, back to the suggested value */
export function writeSetting(key: string, value: string | null): void {
  if (value === null) db().prepare('DELETE FROM settings WHERE key = ?').run(key);
  else
    db()
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      )
      .run(key, value, nowIso());
}
