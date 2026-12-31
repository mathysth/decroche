import { DEFAULT_CURRENCY, type Currency } from './countries.js';
import { DEFAULT_LOCALE, LOCALE_TAGS, type Locale } from './locales.js';

/** Formatage selon la langue : dates, heures, montants, nombres, listes et pluriels simples. */

export type DateInput = Date | string | number;

/** Formats de date courants : français, puis anglais */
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

/** Heure : 14:30 (24 h dans les deux langues) */
export const TIME_FORMAT = {
  hour: '2-digit',
  minute: '2-digit',
} as const satisfies Intl.DateTimeFormatOptions;

export interface TimeZoneOption {
  /** Fuseau IANA (celui du studio pour ses créneaux) ; absent : fuseau du navigateur ou du serveur */
  timeZone?: string;
}

export interface CentsOptions extends Omit<Intl.NumberFormatOptions, 'style' | 'currency'> {
  /** Montant rond sans décimales (12 €), sinon avec (12,50 €) */
  trimZeroCents?: boolean;
  /**
   * Devise du montant, l'euro par défaut (« 12,50 € », « €12.50 ») ; « 12,50 CHF » · “CHF 12.50”
   */
  currency?: Currency;
}

/** Formes d'un pluriel simple ; `{count}` est remplacé par le nombre formaté. `zero` sert pour 0 s'il est fourni. */
export interface PluralForms {
  zero?: string;
  one: string;
  other: string;
}

export interface Formatter {
  readonly locale: Locale;
  /** Balise BCP 47 de la langue (« fr-FR ») */
  readonly tag: string;
  /** Date selon un format courant (`DATE_STYLES`, « short » par défaut) ou des options Intl quelconques */
  date(
    value: DateInput,
    style?: DateStyle | Intl.DateTimeFormatOptions,
    options?: TimeZoneOption,
  ): string;
  /** Heure (14:30) */
  time(value: DateInput, options?: TimeZoneOption): string;
  /** Plage horaire (14:00 – 16:30) */
  timeRange(
    start: DateInput,
    end: DateInput,
    options?: TimeZoneOption & { separator?: string },
  ): string;
  /** Montant en centimes → texte dans sa devise, l'euro par défaut (1250 → « 12,50 € », « €12.50 ») */
  cents(amountCents: number, options?: CentsOptions): string;
  /**
   * Symbole d'une devise dans la langue, l'euro par défaut, pour un champ de saisie ou un libellé (« € », « CHF »,
   * « $CA », « $US » · “€”, “CHF”, “CA$”, “US$”)
   */
  currencySymbol(currency?: Currency): string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  /** « a, b et c » · « a, b and c » */
  list(items: readonly string[], options?: Intl.ListFormatOptions): string;
  /** Forme du pluriel selon le nombre (règles de la langue : 0 et 1 au singulier en français) */
  plural(count: number, forms: PluralForms): string;
  /** Jour de la semaine, 0 = dimanche (convention de l'API) : « lundi » · « Monday » */
  weekday(index: number, width?: 'long' | 'short'): string;
  /** Nom d'un pays (code ISO 3166, « DE ») : « Allemagne » · « Germany » ; le code s'il est inconnu */
  regionName(code: string): string;
  /** Formateurs Intl de la langue, mis en cache (formatToParts, cas particuliers) */
  dateTimeFormat(options?: Intl.DateTimeFormatOptions): Intl.DateTimeFormat;
  numberFormat(options?: Intl.NumberFormatOptions): Intl.NumberFormat;
}

/* Construire un formateur Intl coûte cher : un par langue et par jeu d'options */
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

/** Dimanche 29 novembre 2026 (UTC) : jour de référence pour nommer les jours de la semaine */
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

/** Formateur d'une langue (français par défaut), mis en cache */
export function formatter(locale: Locale = DEFAULT_LOCALE): Formatter {
  let value = formatters.get(locale);
  if (!value) {
    value = createFormatter(locale);
    formatters.set(locale, value);
  }
  return value;
}
