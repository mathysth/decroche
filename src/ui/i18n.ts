/**
 * Interface language: choice kept in this browser, otherwise the browser's (French if it is among its languages,
 * English otherwise). Call before loading the other modules: their labels are read at load time, so changing language
 * reloads the page.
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

/** `asked`: a module's isolated page has no memory, the application tells it the language */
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
  // The core goes after: a module doesn't change its texts
  setMessages(locale, { ...server, ...moduleTexts, ...en });
  setServerMessages(Object.keys(server));
}

export function changeLocale(locale: Locale): void {
  if (locale === currentLocale()) return;
  localStorage.setItem(STORAGE_KEY, locale);
  window.location.reload();
}
