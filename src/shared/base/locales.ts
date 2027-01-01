/** Interface languages. French is the default language. */
export const LOCALES = ['fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

/**
 * BCP 47 tag of each language, for Intl, the `lang` attribute and structured data. English follows British formats: day
 * before month, 24-hour times, as in France.
 */
export const LOCALE_TAGS: Readonly<Record<Locale, string>> = { fr: 'fr-FR', en: 'en-GB' };

/** Name of each language in that language, for the selector */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { fr: 'Français', en: 'English' };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** BCP 47 tag of a language (“fr-FR”, “en-GB”) */
export function localeTag(locale: Locale = DEFAULT_LOCALE): string {
  return LOCALE_TAGS[locale];
}
