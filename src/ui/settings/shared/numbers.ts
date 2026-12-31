/** Nombre entier tapé dans un réglage. Hors limites, l'erreur est la phrase à montrer sous le champ. */
import { tr } from '../../../shared/i18n';

export function wholeNumber(text: string, min: number, max: number): number {
  const value = Number(text.replace(/\s/g, '') || NaN);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(tr('Écris un nombre entre {min} et {max}.', { min, max }));
  return value;
}
