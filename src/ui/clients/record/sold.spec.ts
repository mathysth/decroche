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
const SUBSCRIPTION = [line(4_900, 'Abonnement', 'monthly')];

// \s : les montants portent des espaces insécables
describe('soldText', () => {
  it('dit ce qu’il a acheté et ce qu’il doit encore', () => {
    expect(soldText([sale('sold', { payments: paid(44_500) })])).toMatch(
      /^Il a acheté : Site web\. Il reste 445\s€ à payer sur 890\s€\.$/u,
    );
  });

  it('compte ce qu’il doit vente par vente : l’une payée en trop n’efface pas l’autre', () => {
    const sales = [
      sale('delivered', { payments: paid(99_000) }),
      sale('sold', { id: 2, lines: [line(50_000, 'Séance photo')] }),
    ];
    expect(soldText(sales)).toMatch(
      /^Il a acheté : Site web et Séance photo\. Il reste 500\s€ à payer sur 1\s390\s€\.$/u,
    );
  });

  it('compte aussi le solde qui n’est pas encore à payer dans l’échéancier', () => {
    const schedule = { dueCents: 0 } as Sale['schedule'];
    expect(soldText([sale('sold', { payments: paid(44_500), schedule })])).toMatch(
      /Il reste 445\s€ à payer sur 890\s€\.$/u,
    );
  });

  it('sépare l’abonnement de ce qui se paie une fois', () => {
    expect(soldText([sale('sold', { lines: SUBSCRIPTION })])).toMatch(
      /^Il a acheté : Abonnement\. Son abonnement : 49\s€ \/ mois\.$/u,
    );
    expect(soldText([sale('ended', { lines: SUBSCRIPTION })])).toBe(
      'Il avait acheté : Abonnement. Il a arrêté depuis.',
    );
  });

  it('dit ce qui attend sa réponse, et ce qu’il a refusé s’il n’y a que ça', () => {
    expect(soldText([sale('proposed')])).toBe('Il n’a pas encore dit oui pour : Site web.');
    expect(soldText([sale('lost')])).toBe('Il n’a pas voulu : Site web.');
    expect(soldText([sale('lost'), sale('proposed')])).toBe(
      'Il n’a pas encore dit oui pour : Site web.',
    );
  });

  it('nomme chaque chose une fois, et trois au plus quand la liste est longue', () => {
    const lines = ['Site web', 'Logo', 'Séance photo', 'Vidéo', 'Affiches', 'Logo'];
    const many = sale('proposed', { lines: lines.map((label) => line(1_000, label)) });
    expect(soldText([many])).toBe(
      'Il n’a pas encore dit oui pour : Site web, Logo, Séance photo et 2 autres choses.',
    );
  });
});
