import type { TextLanguage } from '../../../shared/types.js';

/** Countries where we write in French (Canada included: the target there is mainly Quebec) */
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

/** French by default; English if the lead's country is known and not French-speaking */
export function textLanguage(country: string | null | undefined): TextLanguage {
  if (!country) return 'fr';
  return FRENCH_SPEAKING.has(country.trim().toUpperCase()) ? 'fr' : 'en';
}
