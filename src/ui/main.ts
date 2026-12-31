import { setupLocale } from './i18n';

/** La langue d'abord : les autres modules lisent leurs libellés dès leur chargement */
void setupLocale()
  // Traductions injoignables : l'interface s'ouvre en français
  .catch(() => undefined)
  .then(() => import('./bootstrap'));
