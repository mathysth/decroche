/** Remises d'un devis ou d'une vente, en centimes. */

export interface DiscountRule {
  type: 'percent' | 'amount';
  value: number;
}

/** Montant d'une remise sur `baseCents` : un pourcentage arrondi au centime, un montant tel quel. Jamais borné. */
export function quoteDiscountCents(
  baseCents: number,
  rule: DiscountRule | null | undefined,
): number {
  if (!rule) return 0;
  if (rule.type === 'amount') return Math.round(rule.value);
  return baseCents > 0 ? Math.round((baseCents * rule.value) / 100) : 0;
}

/**
 * Répartition d'une remise en euros sur des bases (centimes), au prorata, arrondie au centime inférieur. Les centimes
 * d'arrondi vont à la dernière base non nulle, puis, si elle n'a plus de place, aux précédentes en remontant : une part
 * ne dépasse jamais sa base. La somme des parts vaut la remise, ou la somme des bases si la remise la dépasse.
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
