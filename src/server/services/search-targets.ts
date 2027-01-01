/**
 * What modules know about open databases: which codes, tags and categories match the establishments they look for.
 * Provided by the module registry; kept apart so the settings can be tested without a database.
 */
import { simplifyText } from '../../shared/normalize.js';
import type { SearchExclusion } from '../../shared/trade.js';
import type { PlaceKindInfo } from '../../shared/types.js';

export interface SearchTargets {
  targets: readonly PlaceKindInfo[];
  exclude: readonly SearchExclusion[];
}

let read: () => SearchTargets = () => ({ targets: [], exclude: [] });
export function provideSearchTargets(next: () => SearchTargets): void {
  read = next;
}
export const searchTargets = (): SearchTargets => read();

/** Reason to discard a record from an open database, or null. A word counts as a whole, ignoring accents and case. */
export function excludedReason(candidate: { name: string; kind: string | null }): string | null {
  const name = ` ${simplifyText(candidate.name)} `;
  return (
    searchTargets().exclude.find(
      ({ kind, words }) =>
        (!kind || kind === candidate.kind) &&
        words.some((word) => name.includes(` ${simplifyText(word)} `)),
    )?.reason ?? null
  );
}
