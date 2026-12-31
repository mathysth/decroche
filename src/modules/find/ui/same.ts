/** Une recherche se relit toutes les 3 secondes : ce qui n'a pas changé garde son objet, l'écran ne redessine que le reste */
import type { DiscoverySearchDetail } from '../shared/types';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function keepSame(
  before: DiscoverySearchDetail | null,
  next: DiscoverySearchDetail,
): DiscoverySearchDetail {
  if (!before) return next;
  const known = new Map(before.items.map((item) => [item.id, item]));
  return {
    ...next,
    plan: same(before.plan, next.plan) ? before.plan : next.plan,
    items: next.items.map((item) => {
      const old = known.get(item.id);
      return old && same(old, item) ? old : item;
    }),
  };
}
