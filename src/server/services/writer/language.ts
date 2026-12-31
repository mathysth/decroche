import type { TextLanguage } from '../../../shared/types.js';

/** Pays où l'on écrit en français (Canada compris : la cible y est surtout le Québec) */
const FRENCH_SPEAKING = new Set([
  'FR',
  'BE',
  'CH',
  'LU',
  'MC',
  'CA',
  'RE',
  'GP',
  'MQ',
  'GF',
  'YT',
  'NC',
  'PF',
]);

/** Français par défaut ; anglais si le pays du prospect est connu et non francophone */
export function textLanguage(country: string | null | undefined): TextLanguage {
  if (!country) return 'fr';
  return FRENCH_SPEAKING.has(country.trim().toUpperCase()) ? 'fr' : 'en';
}
