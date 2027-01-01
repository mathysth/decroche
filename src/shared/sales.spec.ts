import { describe, expect, it } from 'vitest';

import {
  depositCents,
  lineFromProduct,
  parseEuros,
  salesPlanText,
  saleTotals,
  salesSummary,
  trackPlan,
  type Product,
  type Sale,
} from './sales.js';

const sale = (over: Partial<Sale> = {}): Sale => ({
  id: 1,
  leadId: 1,
  clientName: 'Studio',
  status: 'sold',
  soldOn: '2026-12-10',
  depositPercent: 50,
  lines: [
    {
      productId: 1,
      label: 'Subscription',
      description: null,
      amountCents: 4_900,
      billing: 'monthly',
    },
    { productId: 2, label: 'Website', description: null, amountCents: 49_000, billing: 'once' },
  ],
  notes: null,
  userName: null,
  payments: [
    { id: 1, amountCents: 24_500, recurring: false, paidOn: '2026-12-11', note: null },
    { id: 2, amountCents: 4_900, recurring: true, paidOn: '2026-11-30', note: null },
  ],
  quotes: [],
  ...over,
});

describe('saleTotals', () => {
  it('doesn’t count a subscription payment in the amount left to collect', () => {
    expect(saleTotals(sale())).toMatchObject({ onceCents: 49_000, dueCents: 24_500 });
  });

  it('expects nothing from a proposed or lost sale', () => {
    expect(saleTotals(sale({ status: 'proposed' })).dueCents).toBe(0);
    expect(saleTotals(sale({ status: 'lost' })).dueCents).toBe(0);
  });

  it('doesn’t go below zero if the client overpaid', () => {
    const payments = [
      { id: 1, amountCents: 60_000, recurring: false, paidOn: '2026-12-11', note: null },
    ];
    expect(saleTotals(sale({ payments })).dueCents).toBe(0);
  });
});

describe('trackPlan', () => {
  const due = (dueOn: string, amountCents: number, recurring = false) => ({
    dueOn,
    amountCents,
    recurring,
    label: null,
  });
  const plan = {
    startsOn: '2026-01-31',
    endsOn: '2026-03-31',
    payments: [
      due('2026-03-15', 70_000),
      due('2026-01-31', 30_000),
      due('2026-01-31', 5_000, true),
      due('2026-02-28', 5_000, true),
    ],
  };

  it('settles the oldest due date of the same kind first', () => {
    const paid = { amountCents: 40_000, recurring: false, paidOn: '2026-02-01' };
    const later = { amountCents: 60_000, recurring: false, paidOn: '2026-02-20' };
    const { payments, dueCents, active } = trackPlan(plan, [paid, later], '2026-02-10');
    expect(payments.map(({ dueOn, paidCents }) => [dueOn, paidCents])).toEqual([
      ['2026-01-31', 30_000],
      ['2026-01-31', 0],
      ['2026-02-28', 0],
      ['2026-03-15', 10_000],
    ]);
    expect({ dueCents, active }).toEqual({ dueCents: 5_000, active: true });
  });

  it('runs neither before the start nor from the end on', () => {
    expect(trackPlan(plan, [], '2026-01-30')).toMatchObject({ dueCents: 0, active: false });
    expect(trackPlan(plan, [], '2026-03-31')).toMatchObject({ dueCents: 110_000, active: false });
    expect(trackPlan({ ...plan, startsOn: null, endsOn: null }, [], '2030-01-01').active).toBe(
      true,
    );
  });
});

describe('salesSummary', () => {
  it('separates the current month from the total', () => {
    expect(salesSummary([sale(), sale({ soldOn: '2026-11-02', payments: [] })], '2026-12')).toEqual(
      {
        soldMonthCents: 49_000,
        soldCents: 98_000,
        collectedMonthCents: 24_500,
        collectedCents: 29_400,
        dueCents: 73_500,
        recurringMonthlyCents: 9_800,
        subscribers: 1,
      },
    );
  });

  it('removes the subscription of a client who left, not what they bought', () => {
    const summary = salesSummary([sale({ status: 'ended' })], '2026-12');
    expect(summary).toMatchObject({
      soldCents: 49_000,
      recurringMonthlyCents: 0,
      subscribers: 0,
    });
  });

  it('counts a client only once, even with two subscriptions', () => {
    const list = [sale(), sale(), sale({ leadId: 2 }), sale({ leadId: null, clientName: 'Hall' })];
    expect(salesSummary(list, '2026-12').subscribers).toBe(3);
  });
});

describe('montants', () => {
  it('reads an amount written the French way', () => {
    expect(parseEuros('1 490,50 €')).toBe(149_050);
    expect(parseEuros('490')).toBe(49_000);
    expect(parseEuros('')).toBeNull();
    expect(parseEuros('-5')).toBeNull();
    expect(parseEuros('10,999')).toBeNull();
  });

  it('rounds the deposit to the cent', () => {
    expect(depositCents(49_999, 30)).toBe(15_000);
  });
});

describe('produits', () => {
  const site: Product = {
    id: 2,
    name: 'Site web',
    description: '3 pages',
    priceMinCents: 40_000,
    priceMaxCents: 90_000,
    billing: 'once',
    archived: false,
    fields: [],
  };

  it('takes a fixed price and leaves the amount of a range to be entered', () => {
    expect(lineFromProduct(site)).toMatchObject({ description: '3 pages', amountCents: null });
    expect(lineFromProduct({ ...site, priceMaxCents: null }).amountCents).toBe(40_000);
  });

  it('writes what we plan to sell, without unknown products', () => {
    expect(salesPlanText({ productIds: [2, 9] }, [site])).toBe('Site web');
  });
});
