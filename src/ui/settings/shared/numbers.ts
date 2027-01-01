/** Integer typed into a setting. Out of bounds, the error is the sentence to show under the field. */
import { tr } from '../../../shared/i18n';

export function wholeNumber(text: string, min: number, max: number): number {
  const value = Number(text.replace(/\s/g, '') || NaN);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(tr('Enter a number between {min} and {max}.', { min, max }));
  return value;
}
