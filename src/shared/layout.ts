/**
 * Place of each tab and each block of a client. The core and modules offer items in a starting order; an administrator
 * arranges, renames or hides them for the whole team, then each person can arrange them for themselves on top. The menu
 * follows the same idea, with spaces: spaces.ts. Pure functions, tested in layout.spec.ts.
 */
import type { OldMenu, SpacesLayout } from './spaces.js';

/** Tabs of a client, blocks of their page */
export const LAYOUT_AREAS = ['lead-tabs', 'lead-blocks'] as const;
export type LayoutArea = (typeof LAYOUT_AREAS)[number];

/** An offered item. The key no longer changes once published: it's what gets remembered. */
export interface Placed {
  key: string;
  label: string;
  /** Already hidden by the underlying layout (the team's) */
  hidden?: boolean;
}
/** What was chosen for it */
export interface LayoutEntry {
  key: string;
  /** Its name instead of the starting one, the same in all languages */
  label?: string;
  hidden?: boolean;
}
/**
 * Everything an owner has chosen. `nav` and `sales` are the menu from before spaces: read as long as they haven't
 * arranged their spaces, never rewritten.
 */
export interface Layout extends Partial<Record<LayoutArea, LayoutEntry[]>>, OldMenu {
  spaces?: SpacesLayout;
  /** Pages already opened by this person: the others are new */
  seen?: string[];
}
/** `team`: the shared one, chosen by an administrator. `mine`: what the person changed for themselves */
export const LAYOUT_OWNERS = ['team', 'mine'] as const;
export type LayoutOwner = (typeof LAYOUT_OWNERS)[number];
export type Layouts = Record<LayoutOwner, Layout>;

export const LAYOUT_KEY = /^[a-z][\w:.-]{0,79}$/i;
export const LAYOUT_LABEL_MAX = 40;
export const LAYOUT_ENTRIES_MAX = 100;
export const SEEN_MAX = 300;

/** Never hidden: without them, you couldn't find your way back */
export const ALWAYS_SHOWN: Record<LayoutArea, readonly string[]> = {
  'lead-tabs': ['info'],
  'lead-blocks': [],
};

/** Starting order: each extra item comes right after the one it names, otherwise at the end */
export function insertAfter<T extends { key: string }>(
  base: readonly T[],
  extras: readonly (T & { after?: string | readonly string[] })[],
): T[] {
  const list = [...base];
  const wanted = ({ after = [] }: { after?: string | readonly string[] }) => [after].flat();
  let waiting = [...extras];
  while (waiting.length) {
    // A module can place itself after another module's page, whatever order they arrive in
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

/** Anything the choices don't know about (a module just added) keeps its starting place, after the same neighbour */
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

/** A disabled module is not on screen while arranging: its place is kept for its return */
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
