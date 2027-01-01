/**
 * Settings editable in the interface (monthly budget, default cap for a search, display currency, dollar → euro rate,
 * qualification threshold). Environment variables only give the initial value; a value saved in the settings table
 * wins. Budgets are in dollars. Pure functions, tested in schema.spec.ts.
 */
import { z } from 'zod';

import { DISPLAY_CURRENCIES } from '../../../shared/money.js';
import type { AppSettings } from '../../../shared/types.js';

export const SETTING_KEYS = [
  'monthlyBudgetUsd',
  'discoveryMaxUsdPerSearch',
  'usdToEur',
  'qualificationThreshold',
  'displayCurrency',
  'followUpDays1',
  'followUpDays2',
  'lastMessageDays',
] as const satisfies readonly (keyof AppSettings)[];

/**
 * Old keys in euros (before) → new key in dollars. Migration 5 converts them; they are still read (divided by the rate)
 * if a database was not converted.
 */
export const LEGACY_EUR_KEYS = {
  monthlyBudgetEur: 'monthlyBudgetUsd',
  discoveryMaxEurPerSearch: 'discoveryMaxUsdPerSearch',
} as const;

/** Default minimum score for a search candidate to be “qualified” */
export const DEFAULT_QUALIFICATION_THRESHOLD = 60;

/** Cap specific to one search, in dollars (same bounds as the default cap) */
export const SearchCapSchema = z
  .number({ message: 'Plafond de la recherche : nombre attendu' })
  .min(0.1, 'Plafond de la recherche : 0,10 $ au moins')
  .max(1_000, 'Plafond de la recherche : 1 000 $ au plus');

/** Delay of a follow-up sequence email, in days after the after-call email */
const followUpDays = (label: string) =>
  z
    .number({ message: `${label} : nombre de jours attendu` })
    .int(`${label} : nombre entier de jours attendu`)
    .min(1, `${label} : 1 jour au moins`)
    .max(90, `${label} : 90 jours au plus`);

/** Bounds of each setting (messages in French for the interface) */
export const SettingsSchema = z.object({
  monthlyBudgetUsd: z
    .number({ message: 'Budget du mois : nombre attendu' })
    .min(0, 'Budget du mois : 0 $ au moins')
    .max(100_000, 'Budget du mois : 100 000 $ au plus'),
  discoveryMaxUsdPerSearch: z
    .number({ message: 'Plafond par recherche : nombre attendu' })
    .min(0.1, 'Plafond par recherche : 0,10 $ au moins')
    .max(1_000, 'Plafond par recherche : 1 000 $ au plus'),
  usdToEur: z
    .number({ message: 'Taux dollar → euro : nombre attendu' })
    .min(0.1, 'Taux dollar → euro : 0,1 au moins')
    .max(10, 'Taux dollar → euro : 10 au plus'),
  qualificationThreshold: z
    .number({ message: 'Seuil de qualification : nombre attendu' })
    .int('Seuil de qualification : nombre entier attendu')
    .min(0, 'Seuil de qualification : 0 au moins')
    .max(100, 'Seuil de qualification : 100 au plus'),
  displayCurrency: z.enum(DISPLAY_CURRENCIES, { message: 'Monnaie : USD ou EUR attendu' }),
  followUpDays1: followUpDays('Relance 1'),
  followUpDays2: followUpDays('Relance 2'),
  lastMessageDays: followUpDays('Dernier message'),
});

/** Text value from the settings table → value of the setting (number, or text for the currency) */
function parseStored(key: keyof AppSettings, raw: string): unknown {
  return key === 'displayCurrency' ? raw : Number(raw);
}

/**
 * Effective values: the saved value if it is readable and within bounds, otherwise the initial value. So a damaged
 * value in the database never blocks the tool.
 */
export function resolveSettings(
  stored: Readonly<Record<string, string>>,
  defaults: AppSettings,
): { values: AppSettings; stored: (keyof AppSettings)[] } {
  const values: AppSettings = { ...defaults };
  const used: (keyof AppSettings)[] = [];
  for (const key of SETTING_KEYS) {
    const raw = stored[key];
    if (raw === undefined) continue;
    const parsed = SettingsSchema.shape[key].safeParse(parseStored(key, raw));
    if (!parsed.success) continue;
    (values as unknown as Record<string, unknown>)[key] = parsed.data;
    used.push(key);
  }
  // Old keys in euros, only if the key in dollars is missing
  for (const [legacy, key] of Object.entries(LEGACY_EUR_KEYS) as [
    keyof typeof LEGACY_EUR_KEYS,
    (typeof LEGACY_EUR_KEYS)[keyof typeof LEGACY_EUR_KEYS],
  ][]) {
    const raw = stored[legacy];
    if (raw === undefined || used.includes(key)) continue;
    const parsed = SettingsSchema.shape[key].safeParse(
      Math.round((Number(raw) / values.usdToEur) * 100) / 100,
    );
    if (!parsed.success) continue;
    values[key] = parsed.data;
    used.push(key);
  }
  return { values, stored: used };
}
