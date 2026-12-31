import { describe, expect, it } from 'vitest';

import { amountWritten, keepWrittenPrices } from './prices.js';

const page = {
  url: 'https://outil.fr/tarifs',
  text: 'Pro 39 €/mois ou 1 188 € par an. Frais : 0,99 %. Équipe 40,50€.',
};
const price = { amount: 39, unit: 'per_month' as const, plan: 'Pro', note: null, url: page.url };

describe('amountWritten', () => {
  it('retrouve un montant tel qu’il est écrit', () => {
    for (const amount of [39, 1188, 0.99, 40.5])
      expect(amountWritten(amount, page.text)).toBe(true);
    expect(amountWritten(39, 'dès 39,00 € HT')).toBe(true);
  });

  it('ne prend pas un morceau d’un autre nombre', () => {
    expect(amountWritten(9, page.text)).toBe(false);
    expect(amountWritten(40, page.text)).toBe(false);
    expect(amountWritten(188, 'soit 1188 €')).toBe(false);
    expect(amountWritten(99, '0,99 %')).toBe(false);
  });
});

describe('keepWrittenPrices', () => {
  it('garde un prix écrit sur la page citée, sans doublon', () => {
    expect(keepWrittenPrices([price, { ...price, plan: 'pro ' }], [page])).toEqual([price]);
  });

  it('écarte un prix inventé, gratuit ou d’une page non lue', () => {
    expect(
      keepWrittenPrices(
        [
          { ...price, amount: 45 },
          { ...price, amount: 0 },
          { ...price, url: 'https://outil.fr/autre' },
        ],
        [page],
      ),
    ).toEqual([]);
  });
});
