/** Settings kept under a key, as text or JSON (settings table) */
import { eq } from 'drizzle-orm';

import { excluded } from './functions.js';
import { db, nowIso } from './index.js';
import { settings } from './schema/index.js';

export function readSetting(key: string): string | null {
  const row = db()
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .get();
  return row?.value ?? null;
}

/** `null`: setting cleared, back to the suggested value */
export function writeSetting(key: string, value: string | null): void {
  if (value === null) db().delete(settings).where(eq(settings.key, key)).run();
  else
    db()
      .insert(settings)
      .values({ key, value, updated_at: nowIso() })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: excluded(settings.value), updated_at: excluded(settings.updated_at) },
      })
      .run();
}
