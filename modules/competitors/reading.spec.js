import { describe, expect, it } from 'vitest';

import { amountWritten, groundedSignals, keepSeen, keepWritten, proSite } from './reading.js';

const page = {
  url: 'https://tool.example/pricing',
  text: 'Pro 39 €/month or 1 188 € per year. Fees: 0,99 %. Team 40,50€.',
};
const price = { amount: 39, unit: 'per_month', plan: 'Pro', note: null, url: page.url };

describe('amountWritten', () => {
  it('finds an amount the way it is written', () => {
    for (const amount of [39, 1188, 0.99, 40.5])
      expect(amountWritten(amount, page.text)).toBe(true);
    expect(amountWritten(39, 'from 39,00 € excl. VAT')).toBe(true);
  });

  it('does not take a piece of another number', () => {
    expect(amountWritten(9, page.text)).toBe(false);
    expect(amountWritten(40, page.text)).toBe(false);
    expect(amountWritten(188, 'or 1188 €')).toBe(false);
    expect(amountWritten(99, '0,99 %')).toBe(false);
  });
});

describe('keepWritten', () => {
  it('keeps a price written on the page it cites, without duplicates', () => {
    const { url, ...kept } = price;
    expect(keepWritten([price, { ...price, plan: 'pro ' }], [page])).toEqual([
      { ...kept, sourceUrl: url },
    ]);
  });

  it('leaves out a price that is made up, free, or from a page that was not read', () => {
    const wrong = [{ amount: 45 }, { amount: 0 }, { url: 'https://tool.example/other' }];
    expect(
      keepWritten(
        wrong.map((change) => ({ ...price, ...change })),
        [page],
      ),
    ).toEqual([]);
  });
});

it('keeps only a fact read on a page that was really seen', () => {
  const review = 'https://fr.trustpilot.com/review/joy.io';
  const signals = [
    { fact: ' Rated 4.5 ', url: review },
    { fact: 'Made up', url: 'https://example.com/reviews' },
    { fact: '', url: review },
    { fact: 'Trapped link', url: 'javascript:alert(1)' },
    { fact: 'Leader', url: page.url },
  ];
  expect(keepSeen(signals, [review])).toHaveLength(1);
  expect(groundedSignals(signals, [page], [{ fact: '', url: review }])).toEqual([
    { fact: 'Rated 4.5', url: review, own: false },
    { fact: 'Leader', url: page.url, own: true },
  ]);
});

it('finds the website meant for companies', () => {
  const links = [
    { text: 'Nos partenaires', url: 'https://www.facebook.com/tool' },
    { text: 'Espace pro', url: 'https://pro.tool.example/' },
  ];
  expect(proSite({ url: 'https://tool.example', links })).toBe('https://pro.tool.example/');
});
