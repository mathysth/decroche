import { describe, expect, it } from 'vitest';

import { clean, dueDay, monthBars, shiftMonth, totalsOf } from './expenses.js';

const expense = (fields = {}) => ({
  name: 'Frais',
  amountCents: 5000,
  frequency: 'monthly',
  startsOn: '2026-01-31',
  endsOn: null,
  included: true,
  ...fields,
});

describe('totalsOf', () => {
  it('répartit l’annuel sur douze mois et ne le compte en sortie qu’à son échéance', () => {
    const expenses = [
      expense(),
      expense({ frequency: 'yearly', amountCents: 12_000 }),
      expense({ frequency: 'once', startsOn: '2026-02-02', amountCents: 2_500 }),
      expense({ included: false }),
    ];
    expect(totalsOf(expenses, '2026-02')).toEqual({
      averageCents: 6000,
      recurringCents: 5000,
      onceCents: 2500,
      outflowCents: 7500,
    });
    expect(totalsOf(expenses, '2027-01').outflowCents).toBe(17_000);
    expect(totalsOf(expenses, '2025-12').outflowCents).toBe(0);
  });

  it('rabaisse une échéance du 31 au dernier jour du mois et respecte la fin de la dépense', () => {
    const february = (endsOn) => totalsOf([expense({ endsOn })], '2026-02');
    expect(february('2026-02-27').outflowCents).toBe(0);
    expect(february('2026-02-28').outflowCents).toBe(5000);
    expect(totalsOf([expense({ endsOn: '2026-02-28' })], '2026-03').averageCents).toBe(0);
  });
});

describe('mois par mois', () => {
  it('garde une dépense arrêtée dans les mois passés', () => {
    const stopped = [expense({ startsOn: '2026-01-05', endsOn: '2026-03-10' })];
    const paid = ['2026-01', '2026-02', '2026-03', '2026-04'].map(
      (month) => totalsOf(stopped, month).outflowCents,
    );
    expect(paid).toEqual([5000, 5000, 5000, 0]);
  });

  it('donne le jour du prélèvement', () => {
    expect(dueDay(expense(), '2026-02')).toBe('2026-02-28');
    expect(dueDay(expense({ frequency: 'yearly' }), '2026-02')).toBeNull();
    expect(dueDay(expense({ frequency: 'yearly' }), '2027-01')).toBe('2027-01-31');
    expect(dueDay(expense({ frequency: 'once' }), '2026-02')).toBeNull();
  });

  it('change d’année', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('va du premier mois payé aux cinq prochains', () => {
    const bars = monthBars([expense({ startsOn: '2026-10-05' })], '2026-12');
    expect(bars.map(({ month }) => month)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
    ]);
    expect(bars.filter(({ planned }) => planned)).toHaveLength(5);
  });
});

describe('clean', () => {
  it('refuse ce qui ne tient pas debout', () => {
    expect(() => clean(expense({ name: ' ' }))).toThrow('nom');
    expect(() => clean(expense({ amountCents: 12.5 }))).toThrow('montant');
    expect(() => clean(expense({ endsOn: '2026-01-01' }))).toThrow('date de fin');
  });

  it('retire la fin d’un achat fait une fois', () => {
    expect(clean(expense({ frequency: 'once', endsOn: '2026-05-01' })).endsOn).toBeNull();
  });
});
