/** A search is reread every 3 seconds: what hasn't changed keeps its object, the screen only redraws the rest */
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
