import { quoteDiscountCents, quoteDiscountSharesCents } from './base/index.js';

import type { SaleLine } from './sales.js';

/** Takes over the historical net prices and recalculates the lines that carry a discount rule. */
export function priceSaleLines(lines: SaleLine[]): SaleLine[] | null {
  const withTotal = lines.filter(({ price }) => price?.totalDiscount);
  if (withTotal.length > 1 || (withTotal.length && withTotal[0]?.billing !== 'once')) return null;
  const totalRule = withTotal[0]?.price?.totalDiscount;
  const firstOnce = lines.findIndex(({ billing }) => billing === 'once');
  const prices = lines.map(({ amountCents, price }) => {
    const grossCents = price?.grossCents ?? amountCents;
    const discount = price?.discount ?? null;
    return {
      grossCents,
      discount,
      netCents: grossCents - quoteDiscountCents(grossCents, discount),
    };
  });
  if (prices.some(({ netCents }) => netCents < 0)) return null;

  const bases = prices.map(({ netCents }, index) =>
    lines[index]?.billing === 'once' ? netCents : 0,
  );
  const once = bases.reduce((sum, value) => sum + value, 0);
  const discounted = quoteDiscountCents(once, totalRule);
  if (discounted > once) return null;
  const shares = quoteDiscountSharesCents(bases, discounted);

  return lines.map(({ price: _price, ...line }, index) => {
    const { grossCents, discount, netCents } = prices[index]!;
    const totalDiscount = index === firstOnce ? (totalRule ?? null) : null;
    const totalShareCents = shares[index] ?? 0;
    return {
      ...line,
      amountCents: netCents - totalShareCents,
      ...(discount || totalDiscount || totalShareCents
        ? {
            price: { grossCents, discount, totalDiscount, totalShareCents },
          }
        : {}),
    };
  });
}
