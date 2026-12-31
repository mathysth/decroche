/** Les appels passés, dits en une phrase puis mis en barres */
import { type CallOutcome, plural, tr } from '../../../sdk/ui';
import type { CallStats, CallStatsDay, StatsPeriod } from '../shared/stats';

/** Ce que donne un appel, du meilleur au moins bon */
export const OUTCOMES: CallOutcome[] = [
  'interesse',
  'rappeler',
  'pas_de_reponse',
  'pas_interesse',
  'autre',
];

const WHEN: Record<StatsPeriod, string> = {
  today: tr('aujourd’hui'),
  '7d': tr('en 7 jours'),
  '30d': tr('en 30 jours'),
  all: tr('depuis le début'),
};
const LENGTH: Record<StatsPeriod, number> = { today: 1, '7d': 7, '30d': 30, all: Infinity };

/** Assez appelé, et est-ce que ça marche ? */
export function headline({ period, totals }: Pick<CallStats, 'period' | 'totals'>): string {
  const count = totals.byOutcome.interesse;
  const facts = { calls: plural(totals.total, 'appel'), when: WHEN[period], count };
  if (!count) return tr('{calls} {when}, et personne d’intéressé.', facts);
  if (count === 1) return tr('{calls} {when}, et un client intéressé.', facts);
  return tr('{calls} {when}, et {count} fois un client intéressé.', facts);
}

/**
 * De quoi comparer : les appels de la même durée, juste avant. `history` : tous les jours depuis le premier appel, le plus
 * récent d'abord. Vide quand on n'appelait pas encore pendant toute cette durée.
 */
export function beforeText(history: readonly CallStatsDay[], period: StatsPeriod): string {
  const days = LENGTH[period];
  const before = history.slice(days, 2 * days);
  const total = before.reduce((sum, { counts }) => sum + counts.total, 0);
  if (!total || before.length < days) return '';
  const calls = plural(total, 'appel');
  return period === 'today'
    ? tr('Hier, c’était {calls}.', { calls })
    : tr('Les {days} jours d’avant, c’était {calls}.', { days, calls });
}

/* ---- Graphique ---------------------------------------------------------------------------------------------------------- */
const MANY = 60;
/** Du plus ancien au plus récent. Sur une longue période, seulement les jours où quelqu'un a appelé. */
export function chartDays(days: readonly CallStatsDay[]): CallStatsDay[] {
  const kept = days.length > MANY ? days.filter(({ counts }) => counts.total) : days;
  return [...kept].reverse();
}

/** Graduations rondes, quatre intervalles au plus : 0, 5, 10 */
export function ticksFor(max: number): number[] {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((size) => max / size <= 4) ?? max;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step);
}

/** Sous la barre : tous les jours d'une semaine ; au-delà, un de temps en temps, dont toujours le dernier */
export function isLabelled(index: number, count: number): boolean {
  const step = count <= 7 ? 1 : Math.ceil(count / 6);
  return (count - 1 - index) % step === 0;
}
