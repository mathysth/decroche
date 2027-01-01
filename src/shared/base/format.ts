import { DEFAULT_CURRENCY, type Currency } from './countries.js';
import { DEFAULT_LOCALE, LOCALE_TAGS, type Locale } from './locales.js';

/** Language-aware formatting: dates, times, amounts, numbers, lists and simple plurals. */

export type DateInput = Date | string | number;

/** Common date formats: French, then English */
export const DATE_STYLES = {
  /** 2 déc. 2026 · 2 Dec 2026 */
  short: { day: 'numeric', month: 'short', year: 'numeric' },
  /** 2 décembre 2026 · 2 December 2026 */
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  /** mercredi 2 décembre · Wednesday 2 December */
  weekday: { weekday: 'long', day: 'numeric', month: 'long' },
  /** mer. 2 déc. · Wed 2 Dec */
  weekdayShort: { weekday: 'short', day: 'numeric', month: 'short' },
  /** 2 déc. · 2 Dec */
  dayMonth: { day: 'numeric', month: 'short' },
  /** décembre 2026 · December 2026 */
  monthYear: { month: 'long', year: 'numeric' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;
export type DateStyle = keyof typeof DATE_STYLES;

/** Time: 14:30 (24 h in both languages) */
export const TIME_FORMAT = {
  hour: '2-digit',
  minute: '2-digit',
} as const satisfies Intl.DateTimeFormatOptions;

export interface TimeZoneOption {
  /** IANA time zone (the studio's for its slots); missing: time zone of the browser or server */
  timeZone?: string;
}

export interface CentsOptions extends Omit<Intl.NumberFormatOptions, 'style' | 'currency'> {
  /** Round amount without decimals (12 €), otherwise with them (12,50 €) */
  trimZeroCents?: boolean;
  /** Currency of the amount, euro by default (“12,50 €”, “€12.50”); “12,50 CHF” · “CHF 12.50” */
  currency?: Currency;
}

/** Forms of a simple plural; `{count}` is replaced by the formatted number. `zero` is used for 0 if provided. */
export interface PluralForms {
  zero?: string;
  one: string;
  other: string;
}

export interface Formatter {
  readonly locale: Locale;
  /** BCP 47 tag of the language (“fr-FR”) */
  readonly tag: string;
  /** Date in a common format (`DATE_STYLES`, “short” by default) or any Intl options */
  date(
    value: DateInput,
    style?: DateStyle | Intl.DateTimeFormatOptions,
    options?: TimeZoneOption,
  ): string;
  /** Time (14:30) */
  time(value: DateInput, options?: TimeZoneOption): string;
  /** Time range (14:00 – 16:30) */
  timeRange(
    start: DateInput,
    end: DateInput,
    options?: TimeZoneOption & { separator?: string },
  ): string;
  /** Amount in cents → text in its currency, euro by default (1250 → “12,50 €”, “€12.50”) */
  cents(amountCents: number, options?: CentsOptions): string;
  /**
   * Symbol of a currency in the language, euro by default, for an input field or a label (“€”, “CHF”, “$CA”, “$US” ·
   * “€”, “CHF”, “CA$”, “US$”)
   */
  currencySymbol(currency?: Currency): string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  /** “a, b et c” · “a, b and c” */
  list(items: readonly string[], options?: Intl.ListFormatOptions): string;
  /** Plural form depending on the number (rules of the language: 0 and 1 are singular in French) */
  plural(count: number, forms: PluralForms): string;
  /** Day of the week, 0 = Sunday (API convention): “lundi” · “Monday” */
  weekday(index: number, width?: 'long' | 'short'): string;
  /** Name of a country (ISO 3166 code, “DE”): “Allemagne” · “Germany”; the code if unknown */
  regionName(code: string): string;
  /** Intl formatters of the language, cached (formatToParts, special cases) */
  dateTimeFormat(options?: Intl.DateTimeFormatOptions): Intl.DateTimeFormat;
  numberFormat(options?: Intl.NumberFormatOptions): Intl.NumberFormat;
}

/* Building an Intl formatter is expensive: one per language and per set of options */
const intlCache = new Map<string, unknown>();

function cachedIntl<T>(kind: string, tag: string, options: object | undefined, make: () => T): T {
  const key = `${kind}|${tag}|${options ? JSON.stringify(options) : ''}`;
  let value = intlCache.get(key) as T | undefined;
  if (value === undefined) {
    value = make();
    intlCache.set(key, value);
  }
  return value;
}

function pluralCategory(tag: string, count: number): Intl.LDMLPluralRule {
  return cachedIntl('p', tag, undefined, () => new Intl.PluralRules(tag)).select(count);
}

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Sunday 29 November 2026 (UTC): reference day for naming the days of the week */
const A_SUNDAY = Date.UTC(2026, 10, 29);

function createFormatter(locale: Locale): Formatter {
  const tag = LOCALE_TAGS[locale];
  const dateTimeFormat = (options?: Intl.DateTimeFormatOptions) =>
    cachedIntl('dt', tag, options, () => new Intl.DateTimeFormat(tag, options));
  const numberFormat = (options?: Intl.NumberFormatOptions) =>
    cachedIntl('n', tag, options, () => new Intl.NumberFormat(tag, options));

  const formatter: Formatter = {
    locale,
    tag,
    dateTimeFormat,
    numberFormat,
    date(value, style = 'short', options) {
      const base = typeof style === 'string' ? DATE_STYLES[style] : style;
      return dateTimeFormat(
        options?.timeZone ? { ...base, timeZone: options.timeZone } : base,
      ).format(toDate(value));
    },
    time(value, options) {
      return dateTimeFormat(
        options?.timeZone ? { ...TIME_FORMAT, timeZone: options.timeZone } : TIME_FORMAT,
      ).format(toDate(value));
    },
    timeRange(start, end, options) {
      return `${formatter.time(start, options)}${options?.separator ?? ' – '}${formatter.time(end, options)}`;
    },
    cents(amountCents, options = {}) {
      const { trimZeroCents, currency = DEFAULT_CURRENCY, ...rest } = options;
      const whole = trimZeroCents && amountCents % 100 === 0 ? { minimumFractionDigits: 0 } : {};
      return numberFormat({
        style: 'currency',
        currency: currency.toUpperCase(),
        ...whole,
        ...rest,
      }).format(amountCents / 100);
    },
    currencySymbol(currency = DEFAULT_CURRENCY) {
      const code = currency.toUpperCase();
      return (
        numberFormat({ style: 'currency', currency: code })
          .formatToParts(0)
          .find(({ type }) => type === 'currency')?.value ?? code
      );
    },
    number(value, options) {
      return numberFormat(options).format(value);
    },
    list(items, options = { style: 'long', type: 'conjunction' }) {
      return cachedIntl('l', tag, options, () => new Intl.ListFormat(tag, options)).format(items);
    },
    plural(count, forms) {
      const form =
        count === 0 && forms.zero !== undefined
          ? forms.zero
          : pluralCategory(tag, count) === 'one'
            ? forms.one
            : forms.other;
      return form.replaceAll('{count}', formatter.number(count));
    },
    regionName(code) {
      return (
        cachedIntl('r', tag, undefined, () => new Intl.DisplayNames(tag, { type: 'region' })).of(
          code,
        ) ?? code
      );
    },
    weekday(index, width = 'long') {
      const day = new Date(A_SUNDAY + (((index % 7) + 7) % 7) * 86_400_000);
      return dateTimeFormat({ weekday: width, timeZone: 'UTC' }).format(day);
    },
  };
  return formatter;
}

const formatters = new Map<Locale, Formatter>();

/** Formatter of a language (French by default), cached */
export function formatter(locale: Locale = DEFAULT_LOCALE): Formatter {
  let value = formatters.get(locale);
  if (!value) {
    value = createFormatter(locale);
    formatters.set(locale, value);
  }
  return value;
}
