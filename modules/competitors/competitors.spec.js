import { expect, it } from 'vitest';

import { hostOf, isReading, pageKey, rangesOf, readPrice, siteUrl } from './competitors.js';

it('completes an address and refuses what is not one', () => {
  expect(siteUrl(' privateaser.com ')).toBe('https://privateaser.com');
  expect(siteUrl('')).toBe('');
  expect(siteUrl('javascript:alert(1)')).toBeNull();
  expect(hostOf('https://www.Privateaser.com/pricing')).toBe('privateaser.com');
  expect(pageKey('https://www.tool.example/pricing/?utm_source=x#price')).toBe(
    pageKey('http://tool.example/pricing?'),
  );
});

it('gives one range per unit', () => {
  const prices = [49, 99, 80].map((amount) => ({ amount, unit: 'per_month' }));
  expect(rangesOf([...prices, { amount: 20, unit: 'percent' }])).toEqual([
    { unit: 'per_month', count: 3, min: 49, median: 80, max: 99 },
    { unit: 'percent', count: 1, min: 20, median: 20, max: 20 },
  ]);
});

it('keeps a typed price, and refuses a commission above 100%', () => {
  const field = { competitorId: 1, unit: 'percent', plan: ' Pro ' };
  expect(readPrice(1250, field)).toMatchObject({ amount: 12.5, plan: 'Pro', sourceUrl: null });
  expect(readPrice(10_001, field)).toBeNull();
  expect(readPrice(null, field)).toBeNull();
});

it('stops believing in a reading started more than ten minutes ago', () => {
  const reading = { startedAt: '2026-12-31T10:00:00.000Z' };
  expect(isReading({ reading }, Date.parse('2026-12-31T10:05:00Z'))).toBe(true);
  expect(isReading({ reading }, Date.parse('2026-12-31T10:15:00Z'))).toBe(false);
  expect(isReading({ reading: null })).toBe(false);
});
