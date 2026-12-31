/**
 * Langue de l'interface : choix gardé dans ce navigateur, sinon celle du navigateur (français s'il fait
 * partie de ses langues, anglais sinon). À appeler avant de charger les autres modules : leurs libellés sont lus au
 * chargement, donc changer de langue recharge la page.
 */
import { isLocale, LOCALE_NAMES, type Locale } from '../shared/base';

import { currentLocale, setMessages, setServerMessages } from '../shared/i18n';

const STORAGE_KEY = 'decroche.locale';

export const LOCALE_OPTIONS = (['fr', 'en'] as const).map((value) => ({
  value,
  label: LOCALE_NAMES[value],
}));

function storedLocale(): Locale | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

function browserLocale(): Locale {
  return navigator.languages.some((language) => language.toLowerCase().startsWith('fr'))
    ? 'fr'
    : 'en';
}

/** `asked` : la page isolée d'un module n'a pas de mémoire, l'application lui dit sa langue */
export async function setupLocale(asked?: Locale): Promise<void> {
  const locale = asked ?? storedLocale() ?? browserLocale();
  document.documentElement.lang = locale;
  if (locale === 'fr') {
    setMessages(locale, {});
    return;
  }
  const [{ en }, { enServer }, { moduleTexts, moduleServerTexts }] = await Promise.all([
    import('./locales/en'),
    import('./locales/en-server'),
    import('./locales/modules'),
  ]);
  const server = { ...moduleServerTexts, ...enServer };
  // Le noyau passe après : un module ne change pas ses textes
  setMessages(locale, { ...server, ...moduleTexts, ...en });
  setServerMessages(Object.keys(server));
}

export function changeLocale(locale: Locale): void {
  if (locale === currentLocale()) return;
  localStorage.setItem(STORAGE_KEY, locale);
  window.location.reload();
}
