/** Les prix d'un concurrent, dits comme au téléphone : « 49 € à 99 € par mois », « 20 % de commission » */
import { money, percent, t } from 'decroche';

import { rangesOf, UNITS } from './competitors.js';

/** Montant puis unité */
const UNIT_TEXTS = {
  per_month: t('par mois'),
  per_year: t('par an'),
  percent: t('de commission'),
  per_booking: t('par réservation'),
};
export const UNIT_OPTIONS = UNITS.map((value) => ({
  value,
  label: value === 'percent' ? t('% de commission') : UNIT_TEXTS[value],
}));

const amountText = (amount, unit) =>
  unit === 'percent' ? percent(amount) : money(Math.round(amount * 100));
export const priceText = ({ amount, unit }) => `${amountText(amount, unit)} ${UNIT_TEXTS[unit]}`;

const spreadText = ({ min, max, unit }) =>
  min === max
    ? priceText({ amount: min, unit })
    : `${t('{low} à {high}', { low: amountText(min, unit), high: amountText(max, unit) })} ${UNIT_TEXTS[unit]}`;
export const spreadsText = (prices) => rangesOf(prices).map(spreadText).join(', ');

const noted = (prices) => prices.filter(({ sourceUrl }) => !sourceUrl);
const shown = (prices) => prices.filter(({ sourceUrl }) => sourceUrl);
/** Le prix à citer : ce qu'on a noté, dit par un client ou vu sur un devis, passe avant ce qu'affiche son site */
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
          ? t('d’après {count} prix notés', { count: own.length })
          : t('d’après un prix noté'),
      site: site.length ? spreadsText(site) : null,
    };
  return site.length
    ? { price: spreadsText(site), origin: t('affiché sur son site'), site: null }
    : null;
}
export const groupsOf = (prices) =>
  [
    { title: t('Prix notés'), prices: noted(prices) },
    { title: t('Ce qu’affiche son site'), prices: shown(prices) },
  ].filter((group) => group.prices.length);
