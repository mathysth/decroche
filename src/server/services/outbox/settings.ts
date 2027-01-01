/**
 * Automatic sending settings, saved as JSON under the `sending` key of the settings table (next to the budget settings,
 * without touching them). Test mode stays on until the founder turns it off.
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { DEFAULT_SENDING_SETTINGS, type SendingSettings } from '../../../shared/outbox.js';
import { excluded } from '../../db/functions.js';
import { db, nowIso } from '../../db/index.js';
import { settings } from '../../db/schema/index.js';
import { parseTime } from './schedule.js';

const KEY = 'sending';

const time = (label: string) =>
  z
    .string()
    .refine((value) => parseTime(value) !== null, `${label}: time in “HH:MM” format expected`);

/** Settings fields, without the cross-check of the window (for partial updates) */
export const SendingSettingsFields = z.object({
  paused: z.boolean(),
  dryRun: z.boolean(),
  windowStart: time('Window start'),
  windowEnd: time('Window end'),
  defaultDailyCap: z
    .number()
    .int('Daily cap: whole number expected')
    .min(1, 'Daily cap: at least 1')
    .max(100, 'Daily cap: at most 100 (beyond that, Google suspends the mailbox)'),
  rampUp: z.array(z.number().int().min(0).max(100)).max(30, 'Warm-up: at most 30 days'),
  minGapMinutes: z
    .number()
    .int('Minimum gap: whole number of minutes')
    .min(1, 'Minimum gap: at least 1 minute')
    .max(120, 'Minimum gap: at most 120 minutes'),
  replyWaitDays: z
    .number()
    .int('Wait after the last message: whole number of days')
    .min(1, 'Wait after the last message: at least 1 day')
    .max(30, 'Wait after the last message: at most 30 days'),
});

export const SendingSettingsSchema = SendingSettingsFields.refine(
  (value) => parseTime(value.windowEnd)! > parseTime(value.windowStart)!,
  {
    message: 'The sending window must end after it starts.',
    path: ['windowEnd'],
  },
);

/** Effective settings: the saved record if it is readable, filled in with the default values */
export function sendingSettings(): SendingSettings {
  const row = db()
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, KEY))
    .get();
  if (!row) return { ...DEFAULT_SENDING_SETTINGS };
  try {
    const parsed = SendingSettingsSchema.safeParse({
      ...DEFAULT_SENDING_SETTINGS,
      ...(JSON.parse(row.value) as object),
    });
    return parsed.success ? parsed.data : { ...DEFAULT_SENDING_SETTINGS };
  } catch {
    return { ...DEFAULT_SENDING_SETTINGS };
  }
}

export function saveSendingSettings(values: SendingSettings): void {
  db()
    .insert(settings)
    .values({ key: KEY, value: JSON.stringify(values), updated_at: nowIso() })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: excluded(settings.value), updated_at: excluded(settings.updated_at) },
    })
    .run();
}
