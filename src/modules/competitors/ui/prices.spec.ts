import { describe, expect, it } from 'vitest';

import { formatPrice, formatShortCents } from '../../../sdk/ui';

import { priceRanges } from '../shared/competitors';
import { knownPrice, priceText, spreadText } from './prices';

const ranges = (...amounts: number[]) =>
  priceRanges(amounts.map((amount) => ({ amount, unit: 'per_month' as const })));

describe('prix d’un concurrent', () => {
  it('se dit avec son unité', () => {
    expect(priceText(49, 'per_month')).toBe(`${formatShortCents(4_900)} par mois`);
    expect(priceText(20, 'percent')).toBe(`${formatPrice(20, 'percent')} de commission`);
  });

  it('ne répète pas l’unité dans une fourchette', () => {
    expect(spreadText(ranges(49, 99)[0]!)).toBe(
      `${formatShortCents(4_900)} à ${formatShortCents(9_900)} par mois`,
    );
    expect(spreadText(ranges(49)[0]!)).toBe(`${formatShortCents(4_900)} par mois`);
  });

  it('cite les prix notés avant ce qu’affiche son site', () => {
    expect(knownPrice({ ranges: ranges(80, 120), publicRanges: ranges(49) })).toEqual({
      price: `${formatShortCents(10_000)} par mois`,
      origin: 'd’après 2 prix notés',
    });
    expect(knownPrice({ ranges: ranges(80), publicRanges: [] })?.origin).toBe(
      'd’après un prix noté',
    );
    expect(knownPrice({ ranges: [], publicRanges: ranges(49) })?.origin).toBe(
      'affiché sur son site',
    );
    expect(knownPrice({ ranges: [], publicRanges: [] })).toBeNull();
  });
});
