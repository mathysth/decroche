/** Montants des réglages : gardés en dollars, tapés dans la monnaie affichée */
import { tr } from '../../../shared/i18n';
import { amountInputValue, displayToUsd, parseAmount } from '../../../shared/money';
import { formatMoney } from '../../format';
import { moneyDisplay } from '../../money';

/** Ce qu'on lit dans le champ */
export const amountText = (usd: number): string => amountInputValue(usd, moneyDisplay.value);

/** Ce qui est tapé, rendu en dollars au centime près. Refusé avec une phrase hors des limites. */
export function usdOf(text: string, min: number, max: number): number {
  const typed = parseAmount(text);
  const usd =
    typed === null ? NaN : Math.round(displayToUsd(typed, moneyDisplay.value) * 100) / 100;
  if (!(usd >= min && usd <= max))
    throw new Error(
      tr('Écris un montant entre {min} et {max}.', {
        min: formatMoney(min),
        max: formatMoney(max),
      }),
    );
  return usd;
}
