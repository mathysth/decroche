import { describe, expect, it } from 'vitest';

import type { Sale, SaleLine, SaleStatus } from '../../../shared/sales';
import { byWait, groupOf, headline, nextAction, saleMenu } from './deals';

const line = (amountCents: number, billing: SaleLine['billing'] = 'once'): SaleLine => ({
  productId: null,
  label: 'Site web',
  description: null,
  amountCents,
  billing,
});
const quote = { id: 1, number: 'D-2026-001', issuedOn: '2026-12-01', validUntil: '2026-12-31' };
const paid = (amountCents: number) => [
  { id: 1, amountCents, recurring: false, paidOn: '2026-12-02', note: null },
];
const sale = (status: SaleStatus, extra: Partial<Sale> = {}): Sale => ({
  id: 1,
  leadId: 1,
  clientName: 'Péniche Alma',
  status,
  soldOn: status === 'proposed' || status === 'lost' ? null : '2026-12-01',
  depositPercent: 50,
  lines: [line(89_000)],
  notes: null,
  userName: null,
  payments: [],
  quotes: [],
  ...extra,
});

describe('groupOf', () => {
  it('waits for the money first, even when it’s delivered', () => {
    expect(groupOf(sale('sold'))).toBe('due');
    expect(groupOf(sale('delivered', { payments: paid(40_000) }))).toBe('due');
  });

  it('sorts a paid sale by what is left to deliver', () => {
    expect(groupOf(sale('sold', { payments: paid(89_000) }))).toBe('todo');
    expect(groupOf(sale('delivered', { payments: paid(89_000) }))).toBe('settled');
    expect(groupOf(sale('ended', { lines: [line(4_900, 'monthly')] }))).toBe('settled');
  });

  it('separates a proposal with a quote from one without', () => {
    expect(groupOf(sale('proposed'))).toBe('todo');
    expect(groupOf(sale('proposed', { quotes: [quote] }))).toBe('quoted');
    expect(groupOf(sale('lost', { quotes: [quote] }))).toBe('lost');
  });
});

describe('byWait', () => {
  it('starts with the quote that has been waiting longest, not the oldest sale', () => {
    const first = sale('proposed', { id: 1, quotes: [quote] });
    const second = sale('proposed', { id: 2, quotes: [{ ...quote, issuedOn: '2026-11-03' }] });
    expect([first, second].sort(byWait)).toEqual([second, first]);
  });

  it('then by the day of the sale', () => {
    const recent = sale('sold', { id: 1, soldOn: '2026-12-10' });
    const old = sale('delivered', { id: 2, soldOn: '2026-10-02' });
    expect([recent, old].sort(byWait)).toEqual([old, recent]);
  });
});

describe('nextAction', () => {
  it('suggests the action that moves the sale forward', () => {
    expect(nextAction(sale('sold'), true)).toBe('payment');
    expect(nextAction(sale('proposed'), true)).toBe('quote');
    expect(nextAction(sale('proposed', { quotes: [quote] }), true)).toBe('accept');
    expect(nextAction(sale('in_progress', { payments: paid(89_000) }), true)).toBe('deliver');
    expect(nextAction(sale('delivered', { payments: paid(89_000) }), true)).toBeNull();
  });

  it('offers a salesperson neither payment nor quote', () => {
    expect(nextAction(sale('sold'), false)).toBeNull();
    expect(nextAction(sale('proposed'), false)).toBe('accept');
    const { others } = saleMenu(sale('sold', { quotes: [quote] }), false);
    expect(others.map((item) => item.key)).toEqual(['deliver', 'edit']);
  });
});

describe('headline', () => {
  it('says what there is to collect and how many quotes are waiting', () => {
    expect(headline(124_000, 3)).toMatch(
      /^1\s240\s€ to collect, and 3 quotes are waiting for an answer\.$/u,
    );
    expect(headline(124_000, 0)).toMatch(/^1\s240\s€ to collect\.$/u);
    expect(headline(0, 1)).toBe('Nothing to collect, and one quote is waiting for an answer.');
    expect(headline(0, 0)).toBe('Nothing to collect, and no quotes waiting for an answer.');
  });
});
