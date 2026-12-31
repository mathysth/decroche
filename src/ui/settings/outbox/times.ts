/** Les heures d'envoi, en mots */
import { tr } from '../../../shared/i18n';
import { hourOf, momentInText } from '../../clients/words';

/** Une heure déjà passée attend que les envois rouvrent : nuit, week-end, fin de pause */
export const departure = (iso: string): string =>
  new Date(iso) <= new Date() ? tr('dès que possible') : momentInText(iso);

/** « 17 h 30 » pour un réglage « 17:30 » */
export function clock(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hourOf(new Date(2000, 0, 1, hours, minutes).toISOString()) || time;
}
