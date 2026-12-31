/** Les fonctions du kit : lire, écouter, savoir où l'on est, écrire un montant ou une date (liste dans shared/kit.ts) */
import { computed, onScopeDispose, ref, shallowReadonly, type Ref } from 'vue';

import { DATE_STYLES, formatter, type DateStyle } from '../../shared/base';
import { currentLocale, tr } from '../../shared/i18n';
import { parseEuros } from '../../shared/sales';
import { errorMessage } from '../api';
import { context, kitHost, type KitEvent } from './host';

type CoreCall = (input?: unknown) => Promise<unknown>;
export type Core = CoreCall & { [name: string]: Core };
/** `core.clients.list({ … })` : chaque nom ajoute un morceau, l'appel part */
function space(path: string): Core {
  return new Proxy((() => undefined) as unknown as Core, {
    get: (_, key) =>
      // `then` : sans ça, un `await core.clients` attendrait pour toujours
      typeof key === 'string' && key !== 'then' ? space(path ? `${path}.${key}` : key) : undefined,
    apply: (_, __, [input]: [unknown]) => kitHost().call(path, input ?? {}),
  });
}
export const core = space('');

/** S'arrête avec la vue qui écoute */
export function on(name: string, run: (event: KitEvent) => void): () => void {
  const stop = kitHost().on(name, run);
  onScopeDispose(stop, true);
  return stop;
}

export function useAsync<T>(read: () => Promise<T>, start: T | null = null) {
  const data = ref(start) as Ref<T | null>;
  const error = ref('');
  const loading = ref(true);
  /** Si deux lectures se croisent, la plus ancienne ne remplace pas la plus récente */
  let latest = 0;
  async function reload(): Promise<void> {
    const mine = (latest += 1);
    loading.value = true;
    try {
      const found = await read();
      if (mine !== latest) return;
      data.value = found;
      error.value = '';
    } catch (failure) {
      if (mine === latest) error.value = errorMessage(failure);
    } finally {
      if (mine === latest) loading.value = false;
    }
  }
  void reload();
  return { data, error, loading, reload };
}

export const useClient = () => computed(() => context.value.client);
/** Dans le bloc `found` : l'entreprise trouvée à l'écran, et le client qu'elle est devenue */
export const useFound = () => computed(() => context.value.found);
export const useSettings = () => computed(() => context.value.settings);
export const usePlace = () =>
  computed(() => ({
    page: context.value.view.replace(/^page:/, ''),
    rest: context.value.rest,
    query: shallowReadonly(context.value.query),
  }));

/** Le texte dans la langue de la personne, tiré de `locales/<langue>.json`, avec ses valeurs */
export const t = (text: string, values?: Record<string, unknown>): string => tr(text, values);

/* ---- Écrire ------------------------------------------------------------------------------------------------------- */

const fmt = () => formatter(currentLocale());
type Maybe<T> = T | null | undefined | '';
const has = <T>(value: Maybe<T>): value is T =>
  value !== null && value !== undefined && value !== '' && !Number.isNaN(value);

export const money = (cents: Maybe<number>): string =>
  has(cents) ? fmt().cents(Number(cents), { trimZeroCents: true }) : '';
/** « 12,50 » tapé dans un champ → 1250 ; null si ce n'est pas un montant */
export const cents = (text: string): number | null => parseEuros(String(text ?? ''));
export const number = (value: Maybe<number>, digits?: number): string =>
  has(value)
    ? fmt().number(Number(value), {
        minimumFractionDigits: digits ?? 0,
        maximumFractionDigits: digits ?? 2,
      })
    : '';
export const percent = (value: Maybe<number>): string =>
  has(value)
    ? fmt().number(Number(value) / 100, { style: 'percent', maximumFractionDigits: 1 })
    : '';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
function dated(value: Maybe<string | number | Date>, write: (day: Date, utc: boolean) => string) {
  if (!has(value)) return '';
  // Un jour n'a pas d'heure : à midi UTC, il reste le même partout
  const plain = typeof value === 'string' && DAY.test(value);
  const day = new Date(plain ? `${value}T12:00:00Z` : value);
  return Number.isNaN(day.getTime()) ? String(value) : write(day, plain);
}
export const date = (value: Maybe<string | number | Date>, style?: DateStyle): string =>
  dated(value, (day, utc) =>
    fmt().date(
      day,
      style && style in DATE_STYLES ? style : 'short',
      utc ? { timeZone: 'UTC' } : undefined,
    ),
  );
export const dateTime = (value: Maybe<string | number | Date>): string =>
  dated(value, (day, utc) =>
    utc
      ? fmt().date(day, 'short', { timeZone: 'UTC' })
      : `${fmt().date(day, 'short')}, ${fmt().time(day)}`,
  );
/** « aujourd’hui », « hier », « il y a 3 jours », « dans 2 mois » */
export function ago(value: Maybe<string | number | Date>): string {
  if (!has(value)) return '';
  const midnight = (day: Date) => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const days = Math.round((midnight(new Date(value)) - midnight(new Date())) / 86_400_000);
  if (Number.isNaN(days)) return String(value);
  const words = new Intl.RelativeTimeFormat(currentLocale(), { numeric: 'auto' });
  if (Math.abs(days) < 31) return words.format(days, 'day');
  return Math.abs(days) < 365
    ? words.format(Math.round(days / 30.4), 'month')
    : words.format(Math.round(days / 365), 'year');
}
export const month = (value: Maybe<string>, style?: 'short'): string =>
  has(value) && /^\d{4}-\d{2}/.test(value)
    ? fmt().date(
        `${value.slice(0, 7)}-15T12:00:00Z`,
        style === 'short' ? { month: 'short' } : 'monthYear',
        { timeZone: 'UTC' },
      )
    : (value ?? '');
export function today(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}
