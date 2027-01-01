/** Settings amounts: stored in dollars, typed in the displayed currency */
import { tr } from '../../../shared/i18n';
import { amountInputValue, displayToUsd, parseAmount } from '../../../shared/money';
import { formatMoney } from '../../format';
import { moneyDisplay } from '../../money';

/** What is read in the field */
export const amountText = (usd: number): string => amountInputValue(usd, moneyDisplay.value);

/** What is typed, returned in dollars to the cent. Refused with a sentence when out of bounds. */
export function usdOf(text: string, min: number, max: number): number {
  const typed = parseAmount(text);
  const usd =
    typed === null ? NaN : Math.round(displayToUsd(typed, moneyDisplay.value) * 100) / 100;
  if (!(usd >= min && usd <= max))
    throw new Error(
      tr('Enter an amount between {min} and {max}.', {
        min: formatMoney(min),
        max: formatMoney(max),
      }),
    );
  return usd;
}
