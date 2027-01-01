/** Discounts on a quote or sale, in cents. */

export interface DiscountRule {
  type: 'percent' | 'amount';
  value: number;
}

/** Amount of a discount on `baseCents`: a percentage rounded to the cent, an amount as is. Never capped. */
export function quoteDiscountCents(
  baseCents: number,
  rule: DiscountRule | null | undefined,
): number {
  if (!rule) return 0;
  if (rule.type === 'amount') return Math.round(rule.value);
  return baseCents > 0 ? Math.round((baseCents * rule.value) / 100) : 0;
}

/**
 * Splitting a discount in euros across bases (cents), pro rata, rounded down to the cent. The rounding cents go to the
 * last non-zero base, then, if it has no room left, to the previous ones going back up: a share never exceeds its base.
 * The sum of the shares equals the discount, or the sum of the bases if the discount exceeds it.
 */
export function quoteDiscountSharesCents(bases: readonly number[], amountCents: number): number[] {
  const room = bases.map((base) => Math.max(0, base));
  const total = room.reduce((sum, base) => sum + base, 0);
  const spread = Math.min(Math.max(0, Math.round(amountCents)), total);
  const shares = room.map(() => 0);
  if (spread <= 0) return shares;
  const last = room.findLastIndex((base) => base > 0);
  let left = spread;
  room.forEach((base, index) => {
    if (index === last) return;
    shares[index] = Math.floor((spread * base) / total);
    left -= shares[index]!;
  });
  for (let index = room.length - 1; index >= 0 && left > 0; index--) {
    const extra = Math.min(left, room[index]! - shares[index]!);
    shares[index]! += extra;
    left -= extra;
  }
  return shares;
}
