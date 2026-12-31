import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-company-'));
});

import { extractSirens, sameName, toAccounts } from './index.js';

describe('extractSirens', () => {
  it('lit un SIREN, un SIRET, un RCS ou un numéro de TVA, une seule fois', () => {
    expect(extractSirens('RCS Paris 807 462 692, SIRET 80746269200052')).toEqual(['807462692']);
    expect(extractSirens('TVA : FR 59 807462692')).toEqual(['807462692']);
    expect(extractSirens('SIREN\u00a0: 799\u202f306\u202f253.')).toEqual(['799306253']);
  });

  it('ignore les téléphones et les numéros à la clé fausse', () => {
    expect(extractSirens('Tél. 0123456789, +33 1 23 45 67 89, réf. 123 456 789')).toEqual([]);
  });
});

describe('sameName', () => {
  const names = ['Privateaser'];
  it('reconnaît l’entreprise, pas son hébergeur', () => {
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

  it('ne prend pas un chiffre confidentiel pour zéro', () => {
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

  it('préfère les comptes de la société à ceux du groupe', () => {
    const accounts = toAccounts([
      row('2022-12-31', 90, 'Public', 'K'),
      row('2022-12-31', 40, 'Public'),
    ]);
    expect(accounts.map((entry) => entry.revenue)).toEqual([40]);
  });
});
