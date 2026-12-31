import { describe, expect, it } from 'vitest';

import { dueDay, expenseTotals, shiftMonth, type ExpenseInput } from './expenses.js';

const expense = (fields: Partial<ExpenseInput>): ExpenseInput => ({
  name: 'Frais',
  amountCents: 5000,
  frequency: 'monthly',
  startsOn: '2026-01-31',
  endsOn: null,
  included: true,
  ...fields,
});

describe('expenseTotals', () => {
  it('répartit l’annuel sur douze mois et ne le compte en sortie qu’à son échéance', () => {
    const expenses = [
      expense({}),
      expense({ frequency: 'yearly', amountCents: 12_000 }),
      expense({ frequency: 'once', startsOn: '2026-02-02', amountCents: 2_500 }),
      expense({ included: false }),
    ];
    expect(expenseTotals(expenses, '2026-02')).toEqual({
      averageRecurringCents: 6000,
      recurringDueCents: 5000,
      oneOffCents: 2500,
      monthlyOutflowCents: 7500,
    });
    expect(expenseTotals(expenses, '2027-01').monthlyOutflowCents).toBe(17_000);
    expect(expenseTotals(expenses, '2025-12').monthlyOutflowCents).toBe(0);
  });

  it('rabaisse une échéance du 31 au dernier jour du mois et respecte la fin de la dépense', () => {
    const february = (end: string) => expenseTotals([expense({ endsOn: end })], '2026-02');
    expect(february('2026-02-27').monthlyOutflowCents).toBe(0);
    expect(february('2026-02-28').monthlyOutflowCents).toBe(5000);
    expect(
      expenseTotals([expense({ endsOn: '2026-02-28' })], '2026-03').averageRecurringCents,
    ).toBe(0);
  });
});

describe('mois par mois', () => {
  it('garde une dépense arrêtée dans les mois passés', () => {
    const stopped = [expense({ startsOn: '2026-01-05', endsOn: '2026-03-10' })];
    const paid = ['2026-01', '2026-02', '2026-03', '2026-04'].map(
      (month) => expenseTotals(stopped, month).monthlyOutflowCents,
    );
    expect(paid).toEqual([5000, 5000, 5000, 0]);
  });

  it('donne le jour du prélèvement', () => {
    expect(dueDay(expense({}), '2026-02')).toBe('2026-02-28');
    expect(dueDay(expense({ frequency: 'yearly' }), '2026-02')).toBeNull();
    expect(dueDay(expense({ frequency: 'yearly' }), '2027-01')).toBe('2027-01-31');
    expect(dueDay(expense({ frequency: 'once' }), '2026-02')).toBeNull();
  });

  it('change d’année', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});
