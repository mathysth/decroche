/** Les textes du kit : `plural` vit dans format.ts, qui lit la monnaie de l'application. Ici, rien que la langue. */
import { currentLocale, tr } from '../../shared/i18n';

export { tr };
export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count.toLocaleString(currentLocale())} ${tr((currentLocale() === 'fr' ? count > 1 : count !== 1) ? many : one)}`;
