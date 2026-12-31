import { describe, expect, it } from 'vitest';

import { addContractMonths, type ContractTerms, trackContract } from './contracts.js';

const terms: ContractTerms = {
  title: 'Site',
  startsOn: '2026-01-31',
  commitmentMonths: 2,
  firstRecurringOn: null,
  balanceOn: '2026-03-15',
  services: 'Un site',
  providerTerms: null,
  clientTerms: null,
  endTerms: null,
};
const line = { productId: null, label: 'Site', description: null } as const;
const content = {
  seller: { name: '', legalForm: '', address: '', siret: '', email: '', phone: '', vatNote: '' },
  client: { name: 'Alma', address: null, email: null, siret: null },
  lines: [
    { ...line, amountCents: 100_000, billing: 'once' as const },
    { ...line, amountCents: 5_000, billing: 'monthly' as const },
  ],
  depositPercent: 30,
  details: null,
};

describe('échéancier d’un contrat', () => {
  it('garde la fin du mois', () => {
    expect(addContractMonths('2026-01-31', 1)).toBe('2026-02-28');
  });

  it('impute un paiement à l’échéance la plus ancienne de sa catégorie', () => {
    const paid = { id: 1, amountCents: 40_000, recurring: false, paidOn: '2026-02-01', note: null };
    const rows = trackContract(terms, content, [paid], '2026-02-10');
    expect(rows.map(({ kind, dueOn, remainingCents }) => [kind, dueOn, remainingCents])).toEqual([
      ['deposit', '2026-01-31', 0],
      ['monthly', '2026-01-31', 5_000],
      ['monthly', '2026-02-28', 5_000],
      ['balance', '2026-03-15', 60_000],
    ]);
  });
});
