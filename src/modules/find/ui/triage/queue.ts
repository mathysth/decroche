/** The sorting order: what is most likely to suit comes first. Pure, tested in queue.spec.ts. */
import type { DiscoveryItem } from '../../shared/types';

type Sortable = Pick<DiscoveryItem, 'id' | 'status' | 'verifyState' | 'qualification' | 'fitScore'>;

const RANK = { qualified: 0, to_check: 1, not_qualified: 2 } as const;
/** Not verified: after everything else */
const UNKNOWN = 3;

const rank = ({ qualification }: Sortable) =>
  qualification ? RANK[qualification.status] : UNKNOWN;

export const byPromise = (a: Sortable, b: Sortable): number =>
  rank(a) - rank(b) || (b.fitScore ?? -1) - (a.fitScore ?? -1) || a.id - b.id;

/** Still to sort one by one: its verification passed, and nothing says it doesn't suit */
export const isToSort = (
  item: Pick<Sortable, 'status' | 'verifyState' | 'qualification'>,
): boolean =>
  item.status === 'pending' &&
  (item.verifyState === 'done' || item.verifyState === 'error') &&
  item.qualification?.status !== 'not_qualified';

export const queueOf = <T extends Sortable>(items: readonly T[]): T[] =>
  items.filter(isToSort).sort(byPromise);

/** The next one in the queue, otherwise the previous one; null when it is the only one left */
export function nextAfter<T extends { id: number }>(queue: readonly T[], id: number): T | null {
  const index = queue.findIndex((item) => item.id === id);
  return queue[index + 1] ?? queue[index - 1] ?? null;
}
