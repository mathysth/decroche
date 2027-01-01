import { describe, expect, it } from 'vitest';

import { extractSirens, sameName, toAccounts } from './index.js';

describe('extractSirens', () => {
  it('reads a SIREN, a SIRET, an RCS or a VAT number, only once', () => {
    expect(extractSirens('RCS Paris 807 462 692, SIRET 80746269200052')).toEqual(['807462692']);
    expect(extractSirens('TVA : FR 59 807462692')).toEqual(['807462692']);
    expect(extractSirens('SIREN\u00a0: 799\u202f306\u202f253.')).toEqual(['799306253']);
  });

  it('ignores phone numbers and numbers with a wrong check digit', () => {
    expect(extractSirens('Tél. 0123456789, +33 1 23 45 67 89, réf. 123 456 789')).toEqual([]);
  });
});

describe('sameName', () => {
  const names = ['Privateaser'];
  it('recognises the company, not its host', () => {
    expect(sameName('JOY PRIVATEASER', names)).toBe(true);
    expect(sameName('OVH', names)).toBe(false);
  });
});

describe('toAccounts', () => {
  const row = (date: string, revenue: number, confidentiality: string, type = 'C') => ({
    date_cloture_exercice: date,
    chiffre_d_affaires: revenue,
    resultat_net: -5,
    type_bilan: type,
    confidentiality,
  });

  it('doesn’t take a confidential figure for zero', () => {
    expect(
      toAccounts([
        row('2021-12-31', 0, 'Partiellement confidentiel'),
        row('2022-12-31', 15_000, 'Public'),
      ]),
    ).toEqual([
      { closedOn: '2022-12-31', revenue: 15_000, netIncome: -5 },
      { closedOn: '2021-12-31', revenue: null, netIncome: -5 },
    ]);
  });

  it('prefers the company’s accounts to the group’s', () => {
    const accounts = toAccounts([
      row('2022-12-31', 90, 'Public', 'K'),
      row('2022-12-31', 40, 'Public'),
    ]);
    expect(accounts.map((entry) => entry.revenue)).toEqual([40]);
  });
});
