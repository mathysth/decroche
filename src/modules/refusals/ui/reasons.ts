/** Pourquoi ils disent non : ce qui est dans l'adresse, les raisons classées et la réponse en une phrase */
import type { LocationQuery, LocationQueryRaw } from 'vue-router';

import { quoted, tr, trServer } from '../../../sdk/ui';

import {
  REFUSAL_PERIODS,
  type RefusalFilters,
  type RefusalPeriod,
  type RefusalRow,
  type RefusalsOverview,
  type RefusalTheme,
} from '../shared/refusals';

export const REFUSALS = '/sales/refusals';
export const SYNTHESIS = `${REFUSALS}/synthesis`;

/* ---- Filtres, dans l'adresse ---------------------------------------------------------------------------------------- */
const DEFAULT_PERIOD: RefusalPeriod = '90d';

export function filtersOf({ period, activity, city, theme }: LocationQuery): RefusalFilters {
  const themeId = Number(theme);
  return {
    period: REFUSAL_PERIODS.find((known) => known === period) ?? DEFAULT_PERIOD,
    activity: typeof activity === 'string' && activity ? activity.slice(0, 40) : null,
    city: typeof city === 'string' && city.trim() ? city : null,
    themeId: Number.isInteger(themeId) && themeId > 0 ? themeId : null,
  };
}

/** Ce qui est réglé par défaut ne s'écrit pas dans l'adresse */
export function queryOf({ period, activity, city, themeId }: RefusalFilters): LocationQueryRaw {
  return {
    ...(period !== DEFAULT_PERIOD && { period }),
    ...(activity && { activity }),
    ...(city && { city }),
    ...(themeId && { theme: themeId }),
  };
}

/** Tous les refus, depuis le début */
export const EVERYTHING: RefusalFilters = {
  period: 'all',
  activity: null,
  city: null,
  themeId: null,
};
export const isEverything = ({ period, activity, city, themeId }: RefusalFilters): boolean =>
  period === 'all' && !activity && !city && !themeId;

/** Pourquoi il n'y a rien à lire */
export function emptyTitle(filters: RefusalFilters): string {
  if (isEverything(filters)) return tr('Personne ne t’a encore dit non');
  return filters.activity || filters.city || filters.themeId
    ? tr('Aucun refus avec ces filtres')
    : tr('Aucun refus sur cette période');
}

/* ---- Raisons ---------------------------------------------------------------------------------------------------------- */
export interface Reason {
  theme: RefusalTheme;
  label: string;
  /** Refus de la période qui la donnent. Un refus peut avoir plusieurs raisons. */
  count: number;
  /** Part des refus de la période, de 0 à 1 */
  share: number;
  /** « 12 ces 90 derniers jours, 9 les 90 jours d'avant » ; vide quand rien ne permet de comparer */
  trend: string;
}

/** Ce qui se change d'une raison (PATCH /refusals/themes/:id) ; `accept` garde celle que l'IA propose */
export type ReasonChange = Partial<
  Pick<RefusalTheme, 'label' | 'description' | 'solutionAvailable' | 'solutionText'>
> & { accept?: true };

/** De la plus entendue à la moins entendue */
export function reasonsOf({
  filters,
  themes,
  stats,
  totalInPeriod,
}: Pick<RefusalsOverview, 'filters' | 'themes' | 'stats' | 'totalInPeriod'>): Reason[] {
  const comparable = stats.some(({ previousCount }) => previousCount > 0);
  return themes
    .map((theme) => {
      const stat = stats.find(({ themeId }) => themeId === theme.id);
      const count = stat?.count ?? 0;
      return {
        theme,
        label: trServer(theme.label),
        count,
        share: totalInPeriod ? count / totalInPeriod : 0,
        trend:
          comparable && stat && (stat.recentCount || stat.previousCount)
            ? tr('{recent} ces {days} derniers jours, {previous} les {days} jours d’avant.', {
                recent: stat.recentCount,
                previous: stat.previousCount,
                days: filters.period === '30d' ? 30 : 90,
              })
            : '',
      };
    })
    .sort((a, b) => b.count - a.count);
}

/** Refus d'une même personne : un client qui l'a dit deux fois ne compte qu'une fois, avec sa dernière phrase */
export function onePerClient(rows: readonly RefusalRow[]): RefusalRow[] {
  const seen = new Set<number>();
  return rows.filter(({ leadId }) => !seen.has(leadId) && seen.add(leadId));
}

export interface Voice extends Reason {
  /** Ceux qui l'ont dit, le plus récent d'abord */
  rows: RefusalRow[];
}
/**
 * Les raisons, comptées en clients. « Autre » n'est pas une raison : ceux qui n'ont que celle-là sont à part, il reste à
 * comprendre pourquoi ils ont dit non.
 */
export function voicesOf(overview: RefusalsOverview): {
  voices: Voice[];
  vague: RefusalRow[];
  people: number;
} {
  const people = onePerClient(overview.rows).length;
  const other = overview.themes.find(({ slug }) => slug === 'other')?.id;
  const voices = reasonsOf(overview)
    .filter(({ theme }) => theme.id !== other)
    .map((reason) => {
      const rows = onePerClient(
        overview.rows.filter(({ themeIds }) => themeIds.includes(reason.theme.id)),
      );
      return { ...reason, rows, count: rows.length, share: people ? rows.length / people : 0 };
    })
    .sort((a, b) => b.count - a.count);
  const clear = new Set(voices.flatMap(({ rows }) => rows.map(({ leadId }) => leadId)));
  const vague = onePerClient(overview.rows).filter(({ leadId }) => !clear.has(leadId));
  return { voices, vague, people };
}

/** La raison qui revient, devant toutes les autres. « Autre » n'en est pas une. */
export function mainReason(reasons: readonly Reason[]): Reason | null {
  const [first, second] = reasons.filter(({ theme }) => theme.slug !== 'other');
  return first && first.count > 1 && first.count !== second?.count ? first : null;
}

export function headline(reasons: readonly Reason[], total: number): string {
  const main = mainReason(reasons);
  if (main) return tr('Ils te disent surtout {reason}.', { reason: quoted(main.label) });
  return tr('{count} {count:client t’a|clients t’ont} dit non.', { count: total });
}
