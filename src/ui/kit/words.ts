/** The kit texts: `plural` lives in format.ts, which reads the application's currency. Here, only the language. */
import { currentLocale, tr } from '../../shared/i18n';

export { tr };
export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count.toLocaleString(currentLocale())} ${tr((currentLocale() === 'fr' ? count > 1 : count !== 1) ? many : one)}`;
