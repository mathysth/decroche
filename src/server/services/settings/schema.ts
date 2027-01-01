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
  .number({ message: 'Search cap: number expected' })
  .min(0.1, 'Search cap: at least $0.10')
  .max(1_000, 'Search cap: at most $1,000');

/** Delay of a follow-up sequence email, in days after the after-call email */
const followUpDays = (label: string) =>
  z
    .number({ message: `${label}: number of days expected` })
    .int(`${label}: whole number of days expected`)
    .min(1, `${label}: at least 1 day`)
    .max(90, `${label}: at most 90 days`);

/** Bounds of each setting (messages in French for the interface) */
export const SettingsSchema = z.object({
  monthlyBudgetUsd: z
    .number({ message: 'Monthly budget: number expected' })
    .min(0, 'Monthly budget: at least $0')
    .max(100_000, 'Monthly budget: at most $100,000'),
  discoveryMaxUsdPerSearch: z
    .number({ message: 'Cap per search: number expected' })
    .min(0.1, 'Cap per search: at least $0.10')
    .max(1_000, 'Cap per search: at most $1,000'),
  usdToEur: z
    .number({ message: 'Dollar → euro rate: expected a number' })
    .min(0.1, 'Dollar → euro rate: at least 0.1')
    .max(10, 'Dollar → euro rate: at most 10'),
  qualificationThreshold: z
    .number({ message: 'Qualification threshold: number expected' })
    .int('Qualification threshold: whole number expected')
    .min(0, 'Qualification threshold: at least 0')
    .max(100, 'Qualification threshold: at most 100'),
  displayCurrency: z.enum(DISPLAY_CURRENCIES, { message: 'Currency: expected USD or EUR' }),
  followUpDays1: followUpDays('Follow-up 1'),
  followUpDays2: followUpDays('Follow-up 2'),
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
