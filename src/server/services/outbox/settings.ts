/**
 * Automatic sending settings, saved as JSON under the `sending` key of the settings table (next to the budget settings,
 * without touching them). Test mode stays on until the founder turns it off.
 */
import { z } from 'zod';

import { DEFAULT_SENDING_SETTINGS, type SendingSettings } from '../../../shared/outbox.js';
import { db, nowIso } from '../../db/index.js';
import { parseTime } from './schedule.js';

const KEY = 'sending';

const time = (label: string) =>
  z.string().refine((value) => parseTime(value) !== null, `${label} : heure « HH:MM » attendue`);

/** Settings fields, without the cross-check of the window (for partial updates) */
export const SendingSettingsFields = z.object({
  paused: z.boolean(),
  dryRun: z.boolean(),
  windowStart: time('Début de la fenêtre'),
  windowEnd: time('Fin de la fenêtre'),
  defaultDailyCap: z
    .number()
    .int('Plafond par jour : nombre entier attendu')
    .min(1, 'Plafond par jour : 1 au moins')
    .max(100, 'Plafond par jour : 100 au plus (au-delà, Google suspend la boîte)'),
  rampUp: z.array(z.number().int().min(0).max(100)).max(30, 'Montée en charge : 30 jours au plus'),
  minGapMinutes: z
    .number()
    .int('Écart minimal : nombre entier de minutes')
    .min(1, 'Écart minimal : 1 minute au moins')
    .max(120, 'Écart minimal : 120 minutes au plus'),
  replyWaitDays: z
    .number()
    .int('Attente après le dernier message : nombre entier de jours')
    .min(1, 'Attente après le dernier message : 1 jour au moins')
    .max(30, 'Attente après le dernier message : 30 jours au plus'),
});

export const SendingSettingsSchema = SendingSettingsFields.refine(
  (value) => parseTime(value.windowEnd)! > parseTime(value.windowStart)!,
  {
    message: 'La fin de la fenêtre d’envoi doit suivre son début.',
    path: ['windowEnd'],
  },
);

/** Effective settings: the saved record if it is readable, filled in with the default values */
export function sendingSettings(): SendingSettings {
  const row = db().prepare('SELECT value FROM settings WHERE key = ?').get(KEY) as
    { value: string } | undefined;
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
    .prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    )
    .run(KEY, JSON.stringify(values), nowIso());
}
