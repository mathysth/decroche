/**
 * Amounts in the tool: the dollar is the reference currency, as in the Anthropic console. Costs and budgets are stored
 * in dollars; display follows the `displayCurrency` setting (dollars by default, euros with the rate from the
 * `usdToEur` setting). Shared by the server (stop messages) and the interface.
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

/** Amount in dollars → amount in the displayed currency */
export function usdToDisplay(usd: number, display: MoneyDisplay): number {
  return display.displayCurrency === 'EUR' ? usd * display.usdToEur : usd;
}

/** Amount entered in the displayed currency → dollars */
export function displayToUsd(amount: number, display: MoneyDisplay): number {
  return display.displayCurrency === 'EUR' ? amount / display.usdToEur : amount;
}

/** Shared formatter (no hardcoded language) */
const fmt = formatter(currentLocale());

/** “4,20 $” or “3,86 €”. Small amounts (less than a cent, cost of a call) keep three decimals to avoid showing 0,00. */
export function formatMoney(usd: number, display: MoneyDisplay): string {
  const amount = usdToDisplay(usd, display);
  const digits = amount !== 0 && Math.abs(amount) < 0.01 ? 3 : 2;
  // Intl's narrow non-breaking space → plain non-breaking space, more readable in plain-text messages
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

/** Reading an amount typed by hand: accepts a comma or a dot, spaces and the symbol. Null if unreadable. */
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

/** Value to put in an input field: amount rounded to the cent, French decimal comma */
export function amountInputValue(usd: number, display: MoneyDisplay): string {
  const amount = Math.round(usdToDisplay(usd, display) * 100) / 100;
  return String(amount).replace('.', ',');
}
