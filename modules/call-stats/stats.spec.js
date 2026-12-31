import { describe, expect, it } from 'vitest';

import { before, byDay, byPerson, chartDays, count, shiftDay, within } from './stats.js';

const TODAY = '2026-12-31';
/** `totals[0]` : aujourd'hui, `totals[1]` : hier… */
const calls = (...totals) =>
  totals.flatMap((total, ago) =>
    Array.from({ length: total }, (_, index) => ({
      day: shiftDay(TODAY, -ago),
      clientId: index,
      outcome: 'rappeler',
      userId: 1,
      by: 'Ana',
    })),
  );
const every = (days, total) => calls(...Array(days).fill(total));

describe('compter', () => {
  it('range une issue inconnue dans « autre » et compte chaque client une fois', () => {
    const [call] = calls(1);
    const result = count([call, { ...call, outcome: 'interesse' }, { ...call, outcome: 'zzz' }]);
    expect(result.total).toBe(3);
    expect(result.clients).toBe(1);
    expect(result.byOutcome).toMatchObject({ rappeler: 1, interesse: 1, autre: 1 });
  });

  it('garde les jours de la période', () => {
    expect(within(calls(3, 12), 'today', TODAY)).toHaveLength(3);
    expect(within(every(20, 1), '7d', TODAY)).toHaveLength(7);
    expect(within(every(20, 1), 'all', TODAY)).toHaveLength(20);
  });

  it('met la personne la plus active en premier', () => {
    const [call] = calls(1);
    const people = byPerson([call, { ...call, userId: null, by: null }, call]);
    expect(people.map(({ key }) => key)).toEqual(['1', 'none']);
  });
});

describe('comparer', () => {
  it('prend la même durée juste avant', () => {
    expect(before(calls(3, 12), 'today', TODAY)).toBe(12);
    expect(before(every(14, 2), '7d', TODAY)).toBe(14);
  });

  it('ne compare pas à une durée où l’on n’appelait pas encore', () => {
    expect(before(every(13, 2), '7d', TODAY)).toBeNull();
    expect(before(calls(3, 0), 'today', TODAY)).toBeNull();
    expect(before(calls(3, 12), 'all', TODAY)).toBeNull();
  });
});

describe('graphique', () => {
  it('va du plus ancien au plus récent et garde les jours sans appel', () => {
    const days = byDay(calls(3, 0, 5), '2026-12-29', TODAY);
    expect(chartDays(days).map((day) => day.counts.total)).toEqual([5, 0, 3]);
  });

  it('ne garde que les jours d’appel sur une longue période', () => {
    const some = calls(3, ...Array(80).fill(0), 5);
    expect(chartDays(byDay(some, shiftDay(TODAY, -81), TODAY))).toHaveLength(2);
  });
});
