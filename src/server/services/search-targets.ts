/**
 * Ce que les modules savent des bases ouvertes : quels codes, tags et catégories correspondent aux établissements qu'ils
 * cherchent. Donné par le registre des modules ; à part, pour que les réglages se testent sans base de données.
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

/** Raison d'écarter une fiche d'une base ouverte, ou null. Un mot compte entier, sans accent ni majuscule. */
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
