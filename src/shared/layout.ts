/**
 * Place de chaque onglet et de chaque bloc d'un client. Le noyau et les modules proposent des éléments dans un ordre de
 * départ ; un administrateur les range, les renomme ou les cache pour toute l'équipe, puis chacun peut les arranger pour
 * lui par-dessus. Le menu suit la même idée, en espaces : spaces.ts. Fonctions pures, testées dans layout.spec.ts.
 */
import type { OldMenu, SpacesLayout } from './spaces.js';

/** Onglets d'un client, blocs de sa page */
export const LAYOUT_AREAS = ['lead-tabs', 'lead-blocks'] as const;
export type LayoutArea = (typeof LAYOUT_AREAS)[number];

/** Un élément proposé. La clé ne change plus une fois publiée : c'est elle qui est retenue. */
export interface Placed {
  key: string;
  label: string;
  /** Déjà caché par la disposition d'avant (celle de l'équipe) */
  hidden?: boolean;
}
/** Ce qu'on a choisi pour lui */
export interface LayoutEntry {
  key: string;
  /** Son nom à la place de celui de départ, le même dans toutes les langues */
  label?: string;
  hidden?: boolean;
}
/**
 * Tout ce qu'un propriétaire a choisi. `nav` et `sales` sont le menu d'avant les espaces : lus tant qu'il n'a pas rangé ses
 * espaces, jamais réécrits.
 */
export interface Layout extends Partial<Record<LayoutArea, LayoutEntry[]>>, OldMenu {
  spaces?: SpacesLayout;
  /** Pages déjà ouvertes par cette personne : les autres sont nouvelles */
  seen?: string[];
}
/** `team` : la commune, choisie par un administrateur. `mine` : ce que la personne a changé pour elle */
export const LAYOUT_OWNERS = ['team', 'mine'] as const;
export type LayoutOwner = (typeof LAYOUT_OWNERS)[number];
export type Layouts = Record<LayoutOwner, Layout>;

export const LAYOUT_KEY = /^[a-z][\w:.-]{0,79}$/i;
export const LAYOUT_LABEL_MAX = 40;
export const LAYOUT_ENTRIES_MAX = 100;
export const SEEN_MAX = 300;

/** Jamais cachés : sans eux, on ne retrouverait plus son chemin */
export const ALWAYS_SHOWN: Record<LayoutArea, readonly string[]> = {
  'lead-tabs': ['info'],
  'lead-blocks': [],
};

/** Ordre de départ : chaque élément de plus vient juste après celui qu'il nomme, sinon à la fin */
export function insertAfter<T extends { key: string }>(
  base: readonly T[],
  extras: readonly (T & { after?: string | readonly string[] })[],
): T[] {
  const list = [...base];
  const wanted = ({ after = [] }: { after?: string | readonly string[] }) => [after].flat();
  let waiting = [...extras];
  while (waiting.length) {
    // Un module peut se placer après la page d'un autre module, quel que soit l'ordre où ils arrivent
    const ready = waiting.filter(
      (extra) => !waiting.some((other) => other !== extra && wanted(extra).includes(other.key)),
    );
    const batch = ready.length ? ready : waiting;
    for (const extra of batch) {
      const before = wanted(extra).find((key) => list.some((item) => item.key === key));
      const at = list.findIndex(({ key }) => key === before);
      list.splice(at < 0 ? list.length : at + 1, 0, extra);
    }
    waiting = waiting.filter((extra) => !batch.includes(extra));
  }
  return list;
}

export type Arranged<T> = T & { hidden: boolean; renamed: boolean };

/** Ce qui est inconnu des choix (un module qu'on vient d'ajouter) garde sa place de départ, après le même voisin */
export function arrange<T extends Placed>(
  items: readonly T[],
  entries: readonly LayoutEntry[] = [],
  area?: LayoutArea,
): Arranged<T>[] {
  const known = new Map(items.map((item) => [item.key, item]));
  const chosen = new Map(entries.map((entry) => [entry.key, entry]));
  const order = [...chosen.keys()].filter((key) => known.has(key));
  items.forEach(({ key }, index) => {
    if (chosen.has(key)) return;
    const before = items[index - 1];
    order.splice(before ? order.indexOf(before.key) + 1 : 0, 0, key);
  });
  return order.map((key) => {
    const item = known.get(key)!;
    const entry = chosen.get(key);
    return {
      ...item,
      label: entry?.label || item.label,
      renamed: !!entry?.label,
      hidden: !!(entry ?? item).hidden && !(area && ALWAYS_SHOWN[area].includes(key)),
    };
  });
}

/** Un module éteint n'est pas à l'écran quand on range : sa place est gardée pour son retour */
export function keepAbsent(
  next: readonly LayoutEntry[],
  before: readonly LayoutEntry[] = [],
): LayoutEntry[] {
  const list = [...next];
  before.forEach((entry, index) => {
    if (list.some(({ key }) => key === entry.key)) return;
    const neighbour = before[index - 1];
    const at = neighbour ? list.findIndex(({ key }) => key === neighbour.key) + 1 : 0;
    list.splice(at, 0, entry);
  });
  return list;
}
