/** Les fonctions du kit : lire, écouter, savoir où l'on est, écrire un montant ou une date (liste dans shared/kit.ts) */
import { computed, effectScope, onScopeDispose, ref, shallowReadonly, watch, type Ref } from 'vue';

import { DATE_STYLES, formatter, type DateStyle } from '../../shared/base';
import { currentLocale, tr, trServer } from '../../shared/i18n';
import { parseEuros } from '../../shared/sales';
import { errorMessage } from '../api';
import { formatBytes } from '../format';
import { context, keptValues, kitHost, type KitEvent } from './host';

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
/** Dans le bloc `sale` : la vente à l'écran */
export const useSale = () => computed(() => context.value.sale);
export const useSettings = () => computed(() => context.value.settings);
export const usePlace = () =>
  computed(() => ({
    page: context.value.view.replace(/^page:/, ''),
    rest: context.value.rest,
    query: shallowReadonly(context.value.query),
  }));

/** Quitter la page avec un texte pas enregistré : l'application demande avant */
export function useUnsaved(dirty: () => boolean): void {
  const tell = (on: boolean) => void kitHost().call('ui.unsaved', { on });
  // Tout de suite : ce qui suit un enregistrement peut changer de page
  watch(dirty, tell, { flush: 'sync', immediate: true });
  onScopeDispose(() => tell(false));
}

const kepts = new Map<string, Ref<unknown>>();
/** La même ref partout pour une clé : elle survit à la vue qui l'a demandée */
export function kept<T>(key: string, start: T): Ref<T> {
  const known = kepts.get(key);
  if (known) return known as Ref<T>;
  const value = ref(keptValues[key] ?? start) as Ref<T>;
  kepts.set(key, value);
  let saved = JSON.stringify(value.value);
  effectScope(true).run(() => {
    watch(
      value,
      (next) => {
        const text = JSON.stringify(next);
        if (text === saved) return;
        saved = text;
        void kitHost().call('ui.keep', { key, value: next });
      },
      { deep: true },
    );
    // Changé dans un autre onglet
    watch(
      () => keptValues[key],
      (next) => {
        saved = JSON.stringify(next);
        value.value = next as T;
      },
    );
  });
  return value;
}

/** Le texte dans la langue de la personne, tiré de `locales/<langue>.json`, avec ses valeurs */
export const t = (text: string, values?: Record<string, unknown>): string =>
  // Un message du serveur se reconnaît malgré ses valeurs ; en français, il n'y a rien à traduire
  values || currentLocale() === 'fr' ? tr(text, values) : trServer(text);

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
/** « hier à 14 h 30 », « lundi 28 décembre à 10 h » */
export function moment(value: Maybe<string | number | Date>): string {
  if (!has(value)) return '';
  const at = new Date(value);
  const days = Math.round((at.setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  if (Number.isNaN(days)) return String(value);
  const when = new Date(value);
  const thisYear = when.getFullYear() === new Date().getFullYear();
  const day =
    Math.abs(days) < 2
      ? new Intl.RelativeTimeFormat(currentLocale(), { numeric: 'auto' }).format(days, 'day')
      : date(when, thisYear || Math.abs(days) < 60 ? 'weekday' : 'long');
  const [hours, minutes] = [when.getHours(), when.getMinutes()];
  const hour =
    currentLocale() === 'fr'
      ? `${hours}\u00a0h${minutes ? `\u00a0${String(minutes).padStart(2, '0')}` : ''}`
      : fmt().time(when);
  return tr('{day} à {hour}', { day, hour });
}
/** Des octets en « 340 Ko » ou « 1,2 Mo » */
export const fileSize = (bytes: Maybe<number>): string =>
  has(bytes) ? formatBytes(Number(bytes)) : '';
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
