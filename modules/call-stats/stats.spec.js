import { describe, expect, it } from 'vitest';

import { before, byDay, byPerson, chartDays, count, shiftDay, within } from './stats.js';

const TODAY = '2026-12-31';
/** `totals[0]`: today, `totals[1]`: yesterday… */
const calls = (...totals) =>
  totals.flatMap((total, ago) =>
    Array.from({ length: total }, (_, index) => ({
      day: shiftDay(TODAY, -ago),
      clientId: index,
      outcome: 'call_back',
      userId: 1,
      by: 'Ana',
    })),
  );
const every = (days, total) => calls(...Array(days).fill(total));

describe('counting', () => {
  it('puts an unknown outcome under “other” and counts each client once', () => {
    const [call] = calls(1);
    const result = count([call, { ...call, outcome: 'interested' }, { ...call, outcome: 'zzz' }]);
    expect(result.total).toBe(3);
    expect(result.clients).toBe(1);
    expect(result.byOutcome).toMatchObject({ call_back: 1, interested: 1, other: 1 });
  });

  it('keeps the days of the period', () => {
    expect(within(calls(3, 12), 'today', TODAY)).toHaveLength(3);
    expect(within(every(20, 1), '7d', TODAY)).toHaveLength(7);
    expect(within(every(20, 1), 'all', TODAY)).toHaveLength(20);
  });

  it('puts the most active person first', () => {
    const [call] = calls(1);
    const people = byPerson([call, { ...call, userId: null, by: null }, call]);
    expect(people.map(({ key }) => key)).toEqual(['1', 'none']);
  });
});

describe('comparing', () => {
  it('takes the same length of time just before', () => {
    expect(before(calls(3, 12), 'today', TODAY)).toBe(12);
    expect(before(every(14, 2), '7d', TODAY)).toBe(14);
  });

  it('does not compare with a time when nobody was calling yet', () => {
    expect(before(every(13, 2), '7d', TODAY)).toBeNull();
    expect(before(calls(3, 0), 'today', TODAY)).toBeNull();
    expect(before(calls(3, 12), 'all', TODAY)).toBeNull();
  });
});

describe('chart', () => {
  it('goes from oldest to newest and keeps the days without calls', () => {
    const days = byDay(calls(3, 0, 5), '2026-12-29', TODAY);
    expect(chartDays(days).map((day) => day.counts.total)).toEqual([5, 0, 3]);
  });

  it('keeps only the days with calls over a long period', () => {
    const some = calls(3, ...Array(80).fill(0), 5);
    expect(chartDays(byDay(some, shiftDay(TODAY, -81), TODAY))).toHaveLength(2);
  });
});
