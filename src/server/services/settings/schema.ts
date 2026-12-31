/**
 * Réglages modifiables dans l'interface (budget du mois, plafond par défaut d'une recherche, monnaie d'affichage, taux
 * dollar → euro, seuil de qualification). Les variables d'environnement ne donnent que la valeur initiale ; une valeur
 * enregistrée dans la table settings l'emporte. Les budgets sont en dollars. Fonctions pures, testées dans
 * schema.spec.ts.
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
 * Anciennes clés en euros (avant) → nouvelle clé en dollars. La migration 5 les convertit ; elles restent lues
 * (divisées par le taux) si une base n'a pas été convertie.
 */
export const LEGACY_EUR_KEYS = {
  monthlyBudgetEur: 'monthlyBudgetUsd',
  discoveryMaxEurPerSearch: 'discoveryMaxUsdPerSearch',
} as const;

/** Score minimal par défaut pour qu'un candidat de recherche soit « qualifié » */
export const DEFAULT_QUALIFICATION_THRESHOLD = 60;

/** Plafond propre à une recherche, en dollars (mêmes bornes que le plafond par défaut) */
export const SearchCapSchema = z
  .number({ message: 'Plafond de la recherche : nombre attendu' })
  .min(0.1, 'Plafond de la recherche : 0,10 $ au moins')
  .max(1_000, 'Plafond de la recherche : 1 000 $ au plus');

/** Délai d'un e-mail de la séquence de suivi, en jours après l'e-mail après l'appel */
const followUpDays = (label: string) =>
  z
    .number({ message: `${label} : nombre de jours attendu` })
    .int(`${label} : nombre entier de jours attendu`)
    .min(1, `${label} : 1 jour au moins`)
    .max(90, `${label} : 90 jours au plus`);

/** Bornes de chaque réglage (messages en français pour l'interface) */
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

/** Valeur texte de la table settings → valeur du réglage (nombre, ou texte pour la monnaie) */
function parseStored(key: keyof AppSettings, raw: string): unknown {
  return key === 'displayCurrency' ? raw : Number(raw);
}

/**
 * Valeurs effectives : la valeur enregistrée si elle est lisible et dans les bornes, sinon la valeur initiale. Une valeur
 * abîmée dans la base ne bloque donc jamais l'outil.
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
  // Anciennes clés en euros, seulement si la clé en dollars manque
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
