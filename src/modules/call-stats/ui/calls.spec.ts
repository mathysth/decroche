import { describe, expect, it } from 'vitest';

import { emptyCounts, type CallCounts, type CallStatsDay } from '../shared/stats';
import { beforeText, chartDays, headline, isLabelled, ticksFor } from './calls';

const counts = (total: number, interested = 0): CallCounts => {
  const empty = emptyCounts();
  return { ...empty, total, byOutcome: { ...empty.byOutcome, interesse: interested } };
};
/** Du plus récent au plus ancien, comme le serveur */
const days = (...totals: number[]): CallStatsDay[] =>
  totals.map((total, index) => ({
    day: `2026-12-${String(31 - (index % 31)).padStart(2, '0')}`,
    counts: counts(total),
    byPerson: {},
  }));

describe('réponse en une phrase', () => {
  it('dit combien d’appels, et si ça marche', () => {
    expect(headline({ period: '7d', totals: counts(42, 5) })).toBe(
      '42 appels en 7 jours, et 5 fois un client intéressé.',
    );
    expect(headline({ period: 'all', totals: counts(8, 1) })).toBe(
      '8 appels depuis le début, et un client intéressé.',
    );
    expect(headline({ period: 'today', totals: counts(1) })).toBe(
      '1 appel aujourd’hui, et personne d’intéressé.',
    );
  });

  it('compare à la même durée juste avant', () => {
    expect(beforeText(days(3, 12), 'today')).toBe('Hier, c’était 12 appels.');
    expect(beforeText(days(...Array<number>(14).fill(2)), '7d')).toBe(
      'Les 7 jours d’avant, c’était 14 appels.',
    );
  });

  it('ne compare pas à une durée où l’on n’appelait pas encore', () => {
    expect(beforeText(days(...Array<number>(13).fill(2)), '7d')).toBe('');
    expect(beforeText(days(3, 0), 'today')).toBe('');
    expect(beforeText(days(3, 12), 'all')).toBe('');
  });
});

describe('graphique', () => {
  it('va du plus ancien au plus récent et garde les jours sans appel', () => {
    expect(chartDays(days(3, 0, 5)).map((day) => day.counts.total)).toEqual([5, 0, 3]);
  });

  it('ne garde que les jours d’appel sur une longue période', () => {
    expect(chartDays(days(3, ...Array<number>(80).fill(0), 5))).toHaveLength(2);
  });

  it('a des graduations rondes qui dépassent le plus grand jour', () => {
    expect(ticksFor(1)).toEqual([0, 1]);
    expect(ticksFor(5)).toEqual([0, 2, 4, 6]);
    expect(ticksFor(18)).toEqual([0, 5, 10, 15, 20]);
  });

  it('écrit tous les jours d’une semaine, puis un de temps en temps', () => {
    const shown = (count: number) =>
      Array.from({ length: count }, (_, index) => index).filter((index) =>
        isLabelled(index, count),
      );
    expect(shown(7)).toHaveLength(7);
    expect(shown(30)).toEqual([4, 9, 14, 19, 24, 29]);
  });
});
