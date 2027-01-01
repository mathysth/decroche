import { describe, expect, it } from 'vitest';

import type { Sale, SaleLine, SaleStatus } from '../../../shared/sales';
import { soldText } from './sold';

const line = (
  amountCents: number,
  label = 'Site web',
  billing: SaleLine['billing'] = 'once',
): SaleLine => ({ productId: null, label, description: null, amountCents, billing });
const paid = (amountCents: number) => [
  { id: 1, amountCents, recurring: false, paidOn: '2026-12-02', note: null },
];
const sale = (status: SaleStatus, extra: Partial<Sale> = {}): Sale => ({
  id: 1,
  leadId: 1,
  clientName: 'Péniche Alma',
  status,
  soldOn: null,
  depositPercent: 50,
  lines: [line(89_000)],
  notes: null,
  userName: null,
  payments: [],
  quotes: [],
  ...extra,
});
const SUBSCRIPTION = [line(4_900, 'Subscription', 'monthly')];

// \s: amounts contain non-breaking spaces
describe('soldText', () => {
  it('says what they bought and what they still owe', () => {
    expect(soldText([sale('sold', { payments: paid(44_500) })])).toMatch(
      /^They bought: Website\. 445\s€ left to pay out of 890\s€\.$/u,
    );
  });

  it('counts what they owe sale by sale: one overpaid doesn’t erase the other', () => {
    const sales = [
      sale('delivered', { payments: paid(99_000) }),
      sale('sold', { id: 2, lines: [line(50_000, 'Photo shoot')] }),
    ];
    expect(soldText(sales)).toMatch(
      /^They bought: Website and Photo shoot\. 500\s€ left to pay out of 1\s390\s€\.$/u,
    );
  });

  it('also counts the balance that isn’t due yet in the payment schedule', () => {
    const schedule = { dueCents: 0 } as Sale['schedule'];
    expect(soldText([sale('sold', { payments: paid(44_500), schedule })])).toMatch(
      /445\s€ left to pay out of 890\s€\.$/u,
    );
  });

  it('separates the subscription from what is paid once', () => {
    expect(soldText([sale('sold', { lines: SUBSCRIPTION })])).toMatch(
      /^They bought: Subscription\. Their subscription: 49\s€ \/ month\.$/u,
    );
    expect(soldText([sale('ended', { lines: SUBSCRIPTION })])).toBe(
      'They had bought: Subscription. They’ve stopped since.',
    );
  });

  it('says what is waiting for their answer, and what they turned down if that’s all there is', () => {
    expect(soldText([sale('proposed')])).toBe('They haven’t said yes yet to: Site web.');
    expect(soldText([sale('lost')])).toBe('They said no to: Site web.');
    expect(soldText([sale('lost'), sale('proposed')])).toBe(
      'They haven’t said yes yet to: Site web.',
    );
  });

  it('names each thing once, and three at most when the list is long', () => {
    const lines = ['Site web', 'Logo', 'Photo shoot', 'Video', 'Affiches', 'Logo'];
    const many = sale('proposed', { lines: lines.map((label) => line(1_000, label)) });
    expect(soldText([many])).toBe(
      'They haven’t said yes yet to: Website, Logo, Photo shoot and 2 other things.',
    );
  });
});
