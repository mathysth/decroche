/** Sending hours, in words */
import { tr } from '../../../shared/i18n';
import { hourOf, momentInText } from '../../clients/words';

/** A time already past waits for sending to reopen: night, weekend, end of pause */
export const departure = (iso: string): string =>
  new Date(iso) <= new Date() ? tr('as soon as possible') : momentInText(iso);

/** “5:30 pm” for a “17:30” setting */
export function clock(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hourOf(new Date(2000, 0, 1, hours, minutes).toISOString()) || time;
}
