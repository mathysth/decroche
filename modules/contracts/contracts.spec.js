import { describe, expect, it } from 'vitest';

import { addMonths, cleaned, endOf, installments, planOf, problemOf } from './contracts.js';

const line = (amountCents, billing) => ({ label: 'Website', amountCents, billing });
const contract = (more = {}) => ({
  title: 'Website',
  startsOn: '2026-01-31',
  commitmentMonths: 2,
  firstRecurringOn: null,
  balanceOn: '2026-03-15',
  services: 'A website',
  client: { name: 'Alma' },
  seller: { address: '1 Harbour Street' },
  lines: [line(100_000, 'once'), line(5_000, 'monthly')],
  depositPercent: 30,
  ...more,
});
const due = (more) =>
  installments(contract(more)).map(({ kind, dueOn, amountCents }) => [kind, dueOn, amountCents]);

describe('payments of a contract', () => {
  it('keeps the end of the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
  });

  it('asks for the deposit at the start, the balance on its date, and every month of the commitment', () => {
    expect(due()).toEqual([
      ['deposit', '2026-01-31', 30_000],
      ['monthly', '2026-01-31', 5_000],
      ['monthly', '2026-02-28', 5_000],
      ['balance', '2026-03-15', 70_000],
    ]);
  });

  it('asks only once without a deposit, or with everything upfront', () => {
    const lines = [line(100_000, 'once')];
    for (const depositPercent of [0, 100])
      expect(due({ lines, depositPercent, commitmentMonths: null, balanceOn: null })).toEqual([
        ['once', '2026-01-31', 100_000],
      ]);
  });

  it('stops at the end of the commitment', () => {
    const lines = [line(12_000, 'yearly')];
    expect(due({ lines, commitmentMonths: 24 }).map(([, day]) => day)).toEqual([
      '2026-01-31',
      '2027-01-31',
    ]);
    expect(
      due({ lines: [line(5_000, 'monthly')], commitmentMonths: 3, firstRecurringOn: '2026-03-01' }),
    ).toHaveLength(2);
  });

  it('tells the sale what is a subscription', () => {
    const plan = planOf(contract());
    expect(plan.endsOn).toBe('2026-03-31');
    expect(plan.payments.map(({ label, recurring }) => [label, recurring])).toEqual([
      ['Deposit', false],
      [null, true],
      [null, true],
      ['Balance', false],
    ]);
  });
});

describe('what is missing', () => {
  it('lets a complete contract through', () => expect(problemOf(contract())).toBeNull());
  it.each([
    ['seller', { seller: { address: '' } }],
    ['title', { title: '' }],
    ['client', { client: { name: '' } }],
    ['startsOn', { startsOn: null }],
    ['months', { commitmentMonths: null }],
    ['months', { commitmentMonths: 1.5 }],
    ['months', { commitmentMonths: 121 }],
    ['firstRecurringOn', { firstRecurringOn: '2026-03-31' }],
    ['balanceOn', { balanceOn: '2026-01-30' }],
    ['services', { services: null }],
    ['long', { endTerms: 'a'.repeat(12_001) }],
  ])('%s', (key, more) => expect(problemOf(contract(more))).toBe(key));
});

it('keeps no empty field, and no date without an amount to pay', () => {
  const form = {
    title: ' Website',
    startsOn: '2026-01-31',
    commitmentMonths: '',
    firstRecurringOn: '2026-02-01',
    balanceOn: '',
    services: ' A website ',
    client: { name: 'Alma', siret: ' ' },
  };
  expect(cleaned(form, [line(100, 'once')])).toMatchObject({
    title: 'Website',
    commitmentMonths: null,
    firstRecurringOn: null,
    balanceOn: null,
    services: 'A website',
    endTerms: null,
    client: { name: 'Alma', address: null, siret: null },
  });
  expect(endOf({ startsOn: '2026-01-31', commitmentMonths: null })).toBeNull();
});
