/**
 * Language the AI writes in for the team: records, search plans, evidence, notes. It follows the interface of the last
 * administrator seen, so that work done in the background, with nobody in front of it, also speaks their language.
 * Texts meant for a client follow the client's country instead (services/writer/language.ts).
 */
import { isLocale, type Locale } from '../../../shared/base/index.js';
import { readSetting, writeSetting } from '../../db/settings.js';

const KEY = 'language';
/** Sent with every request by ui/api.ts */
export const LANGUAGE_HEADER = 'x-decroche-language';

export function teamLanguage(): Locale {
  const kept = readSetting(KEY);
  return isLocale(kept) ? kept : 'en';
}

export function rememberLanguage(language: string | undefined): void {
  if (isLocale(language) && language !== readSetting(KEY)) writeSetting(KEY, language);
}

/** The prompts say “in the user's language”: this says which one */
export const languageLine = (): string =>
  `The user's language: ${teamLanguage() === 'fr' ? 'French' : 'English'}.`;
