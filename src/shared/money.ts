/**
 * Montants de l'outil : le dollar est la monnaie de référence, comme dans la console Anthropic. Les coûts et
 * les budgets sont stockés en dollars ; l'affichage suit le réglage `displayCurrency` (dollars par défaut, euros avec le
 * taux du réglage `usdToEur`). Partagé par le serveur (messages d'arrêt) et l'interface.
 */
import { formatter } from './base/index.js';

import { currentLocale } from './i18n.js';

export type DisplayCurrency = 'USD' | 'EUR';

export const DISPLAY_CURRENCIES = ['USD', 'EUR'] as const satisfies readonly DisplayCurrency[];

export const CURRENCY_SYMBOLS: Record<DisplayCurrency, string> = { USD: '$', EUR: '€' };

export interface MoneyDisplay {
  displayCurrency: DisplayCurrency;
  /** 1 $ = usdToEur € */
  usdToEur: number;
}

/** Montant en dollars → montant dans la monnaie affichée */
export function usdToDisplay(usd: number, display: MoneyDisplay): number {
  return display.displayCurrency === 'EUR' ? usd * display.usdToEur : usd;
}

/** Montant saisi dans la monnaie affichée → dollars */
export function displayToUsd(amount: number, display: MoneyDisplay): number {
  return display.displayCurrency === 'EUR' ? amount / display.usdToEur : amount;
}

/** Formateur partagé (pas de langue écrite en dur) */
const fmt = formatter(currentLocale());

/**
 * « 4,20 $ » ou « 3,86 € ». Les petits montants (moins d'un centime, coût d'un appel) gardent trois décimales pour ne
 * pas afficher 0,00.
 */
export function formatMoney(usd: number, display: MoneyDisplay): string {
  const amount = usdToDisplay(usd, display);
  const digits = amount !== 0 && Math.abs(amount) < 0.01 ? 3 : 2;
  // Espace fine insécable de Intl → espace insécable simple, plus lisible dans les messages en texte brut
  return fmt
    .number(amount, {
      style: 'currency',
      currency: display.displayCurrency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    .replace(/\u202f/g, '\u00a0');
}

/**
 * Lecture d'un montant saisi à la main : accepte la virgule ou le point, les espaces et le symbole. Null si illisible.
 */
export function parseAmount(raw: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = raw
    .replace(/[\s\u00a0\u202f$€]/g, '')
    .replace(',', '.')
    .trim();
  if (!/^-?\d*(\.\d*)?$/.test(cleaned) || cleaned === '' || cleaned === '.' || cleaned === '-')
    return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Valeur à mettre dans un champ de saisie : montant arrondi au centime, virgule française */
export function amountInputValue(usd: number, display: MoneyDisplay): string {
  const amount = Math.round(usdToDisplay(usd, display) * 100) / 100;
  return String(amount).replace('.', ',');
}
