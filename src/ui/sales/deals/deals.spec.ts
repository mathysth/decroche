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
  it('attend d’abord l’argent, même quand c’est livré', () => {
    expect(groupOf(sale('sold'))).toBe('due');
    expect(groupOf(sale('delivered', { payments: paid(40_000) }))).toBe('due');
  });

  it('range une vente payée selon ce qui reste à livrer', () => {
    expect(groupOf(sale('sold', { payments: paid(89_000) }))).toBe('todo');
    expect(groupOf(sale('delivered', { payments: paid(89_000) }))).toBe('settled');
    expect(groupOf(sale('ended', { lines: [line(4_900, 'monthly')] }))).toBe('settled');
  });

  it('sépare une proposition avec devis d’une proposition sans devis', () => {
    expect(groupOf(sale('proposed'))).toBe('todo');
    expect(groupOf(sale('proposed', { quotes: [quote] }))).toBe('quoted');
    expect(groupOf(sale('lost', { quotes: [quote] }))).toBe('lost');
  });
});

describe('byWait', () => {
  it('commence par le devis qui attend depuis le plus longtemps, pas par la vente la plus ancienne', () => {
    const first = sale('proposed', { id: 1, quotes: [quote] });
    const second = sale('proposed', { id: 2, quotes: [{ ...quote, issuedOn: '2026-11-03' }] });
    expect([first, second].sort(byWait)).toEqual([second, first]);
  });

  it('puis par le jour de la vente', () => {
    const recent = sale('sold', { id: 1, soldOn: '2026-12-10' });
    const old = sale('delivered', { id: 2, soldOn: '2026-10-02' });
    expect([recent, old].sort(byWait)).toEqual([old, recent]);
  });
});

describe('nextAction', () => {
  it('propose le geste qui débloque la vente', () => {
    expect(nextAction(sale('sold'), true)).toBe('payment');
    expect(nextAction(sale('proposed'), true)).toBe('quote');
    expect(nextAction(sale('proposed', { quotes: [quote] }), true)).toBe('accept');
    expect(nextAction(sale('in_progress', { payments: paid(89_000) }), true)).toBe('deliver');
    expect(nextAction(sale('delivered', { payments: paid(89_000) }), true)).toBeNull();
  });

  it('ne propose à un commercial ni paiement ni devis', () => {
    expect(nextAction(sale('sold'), false)).toBeNull();
    expect(nextAction(sale('proposed'), false)).toBe('accept');
    const { others } = saleMenu(sale('sold', { quotes: [quote] }), false);
    expect(others.map((item) => item.key)).toEqual(['deliver', 'edit']);
  });
});

describe('headline', () => {
  it('dit ce qu’il y a à encaisser et combien de devis attendent', () => {
    expect(headline(124_000, 3)).toMatch(
      /^1\s240\s€ à encaisser, et 3 devis attendent une réponse\.$/u,
    );
    expect(headline(124_000, 0)).toMatch(/^1\s240\s€ à encaisser\.$/u);
    expect(headline(0, 1)).toBe('Rien à encaisser, et un devis attend une réponse.');
    expect(headline(0, 0)).toBe('Rien à encaisser, et aucun devis n’attend de réponse.');
  });
});
