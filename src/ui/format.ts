import { formatter } from '../shared/base';

import { formatMoney as formatMoneyIn } from '../shared/money';
import { formatPhone } from '../shared/phones';
import { moneyDisplay } from './money';
import { currentLocale, tr } from '../shared/i18n';

/** Formateur partagé, dans la langue de l'interface (pas de langue écrite en dur ailleurs) */
const fmt = formatter(currentLocale());

export function formatDate(value: string | null | undefined): string {
  return value ? fmt.date(value, 'short') : '—';
}

/** Montant en dollars → « 4,20 $ » ou « 3,86 € » selon la monnaie d'affichage (réactif) */
export function formatMoney(usd: number): string {
  return formatMoneyIn(usd, moneyDisplay.value);
}

/** Prix sans décimales inutiles : « 29 € », « 442,80 € » */
export function formatShortCents(cents: number): string {
  return fmt.cents(cents, { trimZeroCents: true });
}

/** « 12 % » ; sous 10 %, un chiffre après la virgule, sinon 0,4 % se lirait « 0 % » */
export function formatPercent(percent: number): string {
  return fmt.number(percent / 100, {
    style: 'percent',
    maximumFractionDigits: percent < 10 ? 1 : 0,
  });
}

/** Grand montant en euros, arrondi : « 8,7 M € » */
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

/** Minutes depuis minuit → « 14:30 » (au-delà de minuit : « 02:00 (+1) ») */
export function minutesToTime(minutes: number): string {
  const day = minutes >= 1440 ? ' (+1)' : '';
  const m = minutes % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}${day}`;
}

/** « 14:30 » → 870 ; null si illisible */
export function timeToMinutes(value: string): number | null {
  const match = value.trim().match(/^(\d{1,2})[:h](\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? '0');
  if (hours > 32 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Date ISO → valeur d'un <input type="datetime-local"> (heure locale) */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

/** Numéro lisible : « 04 65 71 11 20 » pour un numéro français (même en E.164), sinon tel quel */
export function displayPhone(value: string | null | undefined): string {
  return value ? formatPhone(value) : '';
}

/** Jour civil « AAAA-MM-JJ » → « lun. 22 déc. » */
export function formatDay(day: string): string {
  return fmt.date(`${day}T12:00:00Z`, 'weekdayShort', { timeZone: 'UTC' });
}

/** Prix relevé chez un concurrent : « 49 € par mois », « 20 % de commission » */
export function formatPrice(amount: number, unit: string): string {
  if (unit === 'percent')
    return fmt.number(amount / 100, { style: 'percent', maximumFractionDigits: 2 });
  const euros = fmt.cents(Math.round(amount * 100));
  if (unit === 'per_month') return tr('{amount} / mois', { amount: euros });
  if (unit === 'per_year') return tr('{amount} / an', { amount: euros });
  return tr('{amount} / résa', { amount: euros });
}

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** « 3 candidats » : l'accord suit la langue (0 au singulier en français, au pluriel en anglais) ; clés dans en.ts */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${tr(currentLocale() === 'fr' ? (count > 1 ? many : one) : count === 1 ? one : many)}`;
}

/** « 4812 lignes » → « 4 812 lignes » : un fichier peut en avoir des milliers */
export const grouped = (text: string): string =>
  text.replace(/\d{4,}/g, (digits) => fmt.number(Number(digits)));

/** « le nom, le site et le téléphone » */
export const inWords = (words: readonly string[]): string =>
  words.length < 2
    ? words.join('')
    : tr('{list} et {last}', { list: words.slice(0, -1).join(', '), last: words.at(-1) });

export function initialOf(name: string): string {
  return (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
}
