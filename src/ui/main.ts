import { setupLocale } from './i18n';

/** Language first: the other modules read their labels as soon as they load */
void setupLocale()
  // Translations unreachable: the interface opens in French
  .catch(() => undefined)
  .then(() => import('./bootstrap'));
