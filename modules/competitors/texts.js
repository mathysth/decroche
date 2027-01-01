/** A competitor's prices, said as on the phone: “€49 to €99 per month”, “20% commission” */
import { money, percent, t } from 'decroche';

import { rangesOf, UNITS } from './competitors.js';

/** Amount, then unit */
const UNIT_TEXTS = {
  per_month: t('per month'),
  per_year: t('per year'),
  percent: t('commission'),
  per_booking: t('per booking'),
};
export const UNIT_OPTIONS = UNITS.map((value) => ({
  value,
  label: value === 'percent' ? t('% commission') : UNIT_TEXTS[value],
}));

const amountText = (amount, unit) =>
  unit === 'percent' ? percent(amount) : money(Math.round(amount * 100));
export const priceText = ({ amount, unit }) => `${amountText(amount, unit)} ${UNIT_TEXTS[unit]}`;

const spreadText = ({ min, max, unit }) =>
  min === max
    ? priceText({ amount: min, unit })
    : `${t('{low} to {high}', { low: amountText(min, unit), high: amountText(max, unit) })} ${UNIT_TEXTS[unit]}`;
export const spreadsText = (prices) => rangesOf(prices).map(spreadText).join(', ');

const noted = (prices) => prices.filter(({ sourceUrl }) => !sourceUrl);
const shown = (prices) => prices.filter(({ sourceUrl }) => sourceUrl);
/** The price to quote: what we noted, told by a client or seen on a quote, comes before what its website shows */
export function knownPrice(prices) {
  const own = noted(prices);
  const site = shown(prices);
  if (own.length)
    return {
      price: rangesOf(own)
        .map(({ median: amount, unit }) => priceText({ amount, unit }))
        .join(', '),
      origin:
        own.length > 1
          ? t('based on {count} recorded prices', { count: own.length })
          : t('based on one recorded price'),
      site: site.length ? spreadsText(site) : null,
    };
  return site.length
    ? { price: spreadsText(site), origin: t('shown on their website'), site: null }
    : null;
}
export const groupsOf = (prices) =>
  [
    { title: t('Recorded prices'), prices: noted(prices) },
    { title: t('What their website shows'), prices: shown(prices) },
  ].filter((group) => group.prices.length);
