/**
 * Ce que les modules savent des bases ouvertes : quels codes, tags et catégories correspondent aux établissements qu'ils
 * cherchent. Donné par le registre des modules ; à part, pour que les réglages se testent sans base de données.
 */
import type { PlaceKindId, PlaceKindInfo } from '../../shared/types.js';

export interface SearchTargets {
  targets: readonly PlaceKindInfo[];
  /** Raison d'écarter une fiche d'une base ouverte, ou null */
  reject: (candidate: { name: string; kind: string | null }) => string | null;
  legacyTags: Readonly<Record<string, PlaceKindId[]>>;
}

let read: () => SearchTargets = () => ({ targets: [], reject: () => null, legacyTags: {} });
export function provideSearchTargets(next: () => SearchTargets): void {
  read = next;
}
export const searchTargets = (): SearchTargets => read();
