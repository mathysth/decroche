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

/** That of the client's country; `usual` when it isn't known */
export function textLanguage(
  country: string | null | undefined,
  usual: TextLanguage,
): TextLanguage {
  if (!country) return usual;
  return FRENCH_SPEAKING.has(country.trim().toUpperCase()) ? 'fr' : 'en';
}
