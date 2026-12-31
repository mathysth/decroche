/** L'ordre du tri : d'abord ce qui a le plus de chances de convenir. Pur, testé dans queue.spec.ts. */
import type { DiscoveryItem } from '../../shared/types';

type Sortable = Pick<DiscoveryItem, 'id' | 'status' | 'verifyState' | 'qualification' | 'fitScore'>;

const RANK = { qualifie: 0, a_verifier: 1, non_qualifie: 2 } as const;
/** Pas vérifié : après tout le reste */
const UNKNOWN = 3;

const rank = ({ qualification }: Sortable) =>
  qualification ? RANK[qualification.status] : UNKNOWN;

export const byPromise = (a: Sortable, b: Sortable): number =>
  rank(a) - rank(b) || (b.fitScore ?? -1) - (a.fitScore ?? -1) || a.id - b.id;

/** Reste à trier un par un : sa vérification est passée, et rien ne dit qu'il ne convient pas */
export const isToSort = (
  item: Pick<Sortable, 'status' | 'verifyState' | 'qualification'>,
): boolean =>
  item.status === 'pending' &&
  (item.verifyState === 'done' || item.verifyState === 'error') &&
  item.qualification?.status !== 'non_qualifie';

export const queueOf = <T extends Sortable>(items: readonly T[]): T[] =>
  items.filter(isToSort).sort(byPromise);

/** Le suivant dans la file, sinon le précédent ; null quand il n'y a plus que lui */
export function nextAfter<T extends { id: number }>(queue: readonly T[], id: number): T | null {
  const index = queue.findIndex((item) => item.id === id);
  return queue[index + 1] ?? queue[index - 1] ?? null;
}
