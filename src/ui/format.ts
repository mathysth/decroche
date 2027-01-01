import { formatter } from '../shared/base';

import { formatMoney as formatMoneyIn } from '../shared/money';
import { formatPhone } from '../shared/phones';
import { moneyDisplay } from './money';
import { currentLocale, tr } from '../shared/i18n';

/** Shared formatter, in the interface language (no language hardcoded elsewhere) */
const fmt = formatter(currentLocale());

export function formatDate(value: string | null | undefined): string {
  return value ? fmt.date(value, 'short') : '—';
}

/** Amount in dollars → “4,20 $” or “3,86 €” depending on the display currency (reactive) */
export function formatMoney(usd: number): string {
  return formatMoneyIn(usd, moneyDisplay.value);
}

/** Price without needless decimals: “29 €”, “442,80 €” */
export function formatShortCents(cents: number): string {
  return fmt.cents(cents, { trimZeroCents: true });
}

/** “12 %”; under 10%, one digit after the decimal point, otherwise 0.4% would read “0 %” */
export function formatPercent(percent: number): string {
  return fmt.number(percent / 100, {
    style: 'percent',
    maximumFractionDigits: percent < 10 ? 1 : 0,
  });
}

/** Large amount in euros, rounded: “8,7 M €” */
export function formatBigEuros(euros: number): string {
  return fmt.number(euros, {
    style: 'currency',
    currency: 'EUR',
    notation: 'compact',
    maximumFractionDigits: 1,
  });
}

export function weekdayName(index: number): string {
  return fmt.weekday(index, 'long');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024)
    return tr('{number} Ko', { number: fmt.number(Math.max(1, Math.round(bytes / 1024))) });
  return tr('{number} Mo', { number: fmt.number(Math.round((bytes / 1024 / 1024) * 10) / 10) });
}

/** Minutes since midnight → “14:30” (beyond midnight: “02:00 (+1)”) */
export function minutesToTime(minutes: number): string {
  const day = minutes >= 1440 ? ' (+1)' : '';
  const m = minutes % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}${day}`;
}

/** “14:30” → 870; null if unreadable */
export function timeToMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2})[:h](\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? '0');
  if (hours > 32 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** ISO date → value of an <input type="datetime-local"> (local time) */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

/** Readable number: “04 65 71 11 20” for a French number (even in E.164), otherwise as is */
export function displayPhone(value: string | null | undefined): string {
  return value ? formatPhone(value) : '';
}

/** Calendar day “AAAA-MM-JJ” → “lun. 22 déc.” */
export function formatDay(day: string): string {
  return fmt.date(`${day}T12:00:00Z`, 'weekdayShort', { timeZone: 'UTC' });
}

/** Price noted at a competitor: “49 € per month”, “20% commission” */
export function formatPrice(amount: number, unit: string): string {
  if (unit === 'percent')
    return fmt.number(amount / 100, { style: 'percent', maximumFractionDigits: 2 });
  const euros = fmt.cents(Math.round(amount * 100));
  if (unit === 'per_month') return tr('{amount} / mois', { amount: euros });
  if (unit === 'per_year') return tr('{amount} / an', { amount: euros });
  return tr('{amount} / résa', { amount: euros });
}

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** “3 candidates”: agreement follows the language (0 is singular in French, plural in English); keys in en.ts */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${tr(currentLocale() === 'fr' ? (count > 1 ? many : one) : count === 1 ? one : many)}`;
}

/** “4812 lines” → “4 812 lines”: a file can have thousands */
export const grouped = (text: string): string =>
  text.replace(/\d{4,}/g, (digits) => fmt.number(Number(digits)));

/** “the name, the website and the phone” */
export const inWords = (words: readonly string[]): string =>
  words.length < 2
    ? words.join('')
    : tr('{list} et {last}', { list: words.slice(0, -1).join(', '), last: words.at(-1) });

export function initialOf(name: string): string {
  return (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
}
