/** Les prix d'un concurrent, dits comme au téléphone : « 49 € à 99 € par mois », « 20 % de commission » */
import { formatPrice, formatShortCents, tr } from '../../../sdk/ui';
import {
  PRICE_UNIT_LABELS,
  type CompetitorSummary,
  type PriceRange,
  type PriceUnit,
} from '../shared/competitors';

const amountText = (amount: number, unit: PriceUnit) =>
  unit === 'percent' ? formatPrice(amount, unit) : formatShortCents(Math.round(amount * 100));
const unitText = (unit: PriceUnit) =>
  unit === 'percent' ? tr('de commission') : PRICE_UNIT_LABELS[unit];

export const priceText = (amount: number, unit: PriceUnit): string =>
  `${amountText(amount, unit)} ${unitText(unit)}`;

export function spreadText({ min, max, unit }: PriceRange): string {
  if (min === max) return priceText(min, unit);
  const spread = tr('{low} à {high}', { low: amountText(min, unit), high: amountText(max, unit) });
  return `${spread} ${unitText(unit)}`;
}
export const spreadsText = (ranges: readonly PriceRange[]): string =>
  ranges.map(spreadText).join(', ');

export interface KnownPrice {
  price: string;
  /** D'où il vient : des prix notés, ou de son site */
  origin: string;
}
/** Le prix à citer : ce qu'on a noté, dit par un client ou vu sur un devis, passe avant ce qu'affiche son site */
export function knownPrice({
  ranges,
  publicRanges,
}: Pick<CompetitorSummary, 'ranges' | 'publicRanges'>): KnownPrice | null {
  if (ranges.length) {
    const count = ranges.reduce((total, range) => total + range.count, 0);
    return {
      price: ranges.map(({ median, unit }) => priceText(median, unit)).join(', '),
      origin: count > 1 ? tr('d’après {count} prix notés', { count }) : tr('d’après un prix noté'),
    };
  }
  return publicRanges.length
    ? { price: spreadsText(publicRanges), origin: tr('affiché sur son site') }
    : null;
}
