/** Langues de l'interface. Le français est la langue par défaut. */
export const LOCALES = ['fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'fr';

/**
 * Balise BCP 47 de chaque langue, pour Intl, l'attribut `lang` et les données structurées. L'anglais suit les formats britanniques : jour avant le
 * mois, heures sur 24 h, comme en France.
 */
export const LOCALE_TAGS: Readonly<Record<Locale, string>> = { fr: 'fr-FR', en: 'en-GB' };

/** Nom de chaque langue dans cette langue, pour le sélecteur */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { fr: 'Français', en: 'English' };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Balise BCP 47 d'une langue (« fr-FR », « en-GB ») */
export function localeTag(locale: Locale = DEFAULT_LOCALE): string {
  return LOCALE_TAGS[locale];
}
