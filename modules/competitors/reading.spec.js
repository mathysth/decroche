import { describe, expect, it } from 'vitest';

import { amountWritten, groundedSignals, keepSeen, keepWritten, proSite } from './reading.js';

const page = {
  url: 'https://outil.fr/tarifs',
  text: 'Pro 39 €/mois ou 1 188 € par an. Frais : 0,99 %. Équipe 40,50€.',
};
const price = { amount: 39, unit: 'per_month', plan: 'Pro', note: null, url: page.url };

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

describe('keepWritten', () => {
  it('garde un prix écrit sur la page citée, sans doublon', () => {
    const { url, ...kept } = price;
    expect(keepWritten([price, { ...price, plan: 'pro ' }], [page])).toEqual([
      { ...kept, sourceUrl: url },
    ]);
  });

  it('écarte un prix inventé, gratuit ou d’une page non lue', () => {
    const wrong = [{ amount: 45 }, { amount: 0 }, { url: 'https://outil.fr/autre' }];
    expect(
      keepWritten(
        wrong.map((change) => ({ ...price, ...change })),
        [page],
      ),
    ).toEqual([]);
  });
});

it('ne garde qu’un fait lu sur une page vraiment vue', () => {
  const review = 'https://fr.trustpilot.com/review/joy.io';
  const signals = [
    { fact: ' Note de 4,5 ', url: review },
    { fact: 'Inventé', url: 'https://example.com/avis' },
    { fact: '', url: review },
    { fact: 'Lien piégé', url: 'javascript:alert(1)' },
    { fact: 'Leader', url: page.url },
  ];
  expect(keepSeen(signals, [review])).toHaveLength(1);
  expect(groundedSignals(signals, [page], [{ fact: '', url: review }])).toEqual([
    { fact: 'Note de 4,5', url: review, own: false },
    { fact: 'Leader', url: page.url, own: true },
  ]);
});

it('trouve le site où il s’adresse aux entreprises', () => {
  const links = [
    { text: 'Nos partenaires', url: 'https://www.facebook.com/outil' },
    { text: 'Espace pro', url: 'https://pro.outil.fr/' },
  ];
  expect(proSite({ url: 'https://outil.fr', links })).toBe('https://pro.outil.fr/');
});
