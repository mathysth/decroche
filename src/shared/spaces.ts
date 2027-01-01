/**
 * The menu as workspaces. Pages arrive sorted by topic; the team changes that layout, then each person changes their
 * own on top. We only keep what was chosen: a new module takes its place for everyone, and a disabled module gets its
 * place back when it returns. Pure functions, tested in spaces.spec.ts.
 */
import type { UserRole } from './accounts.js';
import type { LayoutEntry } from './layout.js';

/** Topics a module can name in its manifest: prospect, follow, sell, steer */
export const SPACE_CATEGORIES = ['prospect', 'follow', 'sell', 'manage'] as const;
export type SpaceCategory = (typeof SPACE_CATEGORIES)[number];

/** A menu page, seen from here: its key, and the starting spaces it goes into */
export interface SpacePage {
  key: string;
  categories: readonly SpaceCategory[];
}

/** Who the team keeps a space for. This tidies the menu: it is not an access right. */
export interface SpaceAudience {
  roles: UserRole[];
  users: number[];
}

export interface Space {
  /** A topic for a starting space, “own-…” for a created space */
  id: string;
  label?: string;
  icon?: string;
  /** Page that opens with it; null: the last one opened */
  home?: string | null;
  audience?: SpaceAudience;
  keys: string[];
}

/** A chosen spot. `added`: absent from the previous layout; `removed`: taken out of this one. */
interface Place {
  key: string;
  added?: true;
  removed?: true;
}
export type SpaceItem = Place;
/** What was changed in a space; whatever is missing follows the previous layout */
export interface SpaceChoice extends Omit<Space, 'keys'> {
  added?: true;
  removed?: true;
  items?: SpaceItem[];
}
/** Name and icon of a page, the same in all its spaces */
export interface PageChoice {
  key: string;
  label?: string;
  icon?: string;
}
export interface SpacesLayout {
  /** Starting spaces at the time of the choice: one more module does not re-split an already arranged menu */
  base: SpaceCategory[];
  spaces: SpaceChoice[];
  pages: PageChoice[];
}

export const SPACES_MAX = 20;
/** Team ones that someone removed on their side are remembered too */
export const SPACE_CHOICES_MAX = 80;
export const SPACE_ID = /^(?:prospect|follow|sell|manage|own-[a-z0-9]{6,20})$/;
export const ICON_NAME = /^[a-z][a-zA-Z]{0,29}$/;
/** Pages you cannot lose the way to: the menu always leads to them, arranged or not */
const ALWAYS_REACHABLE = ['clients', 'settings'];

/* ---- Starting spaces ----------------------------------------------------------------------------------------------- */

/** A starting space is born from `alone` pages; below that, they go into `into` */
const GROUPING: readonly { id: SpaceCategory; alone: number; into: SpaceCategory }[] = [
  { id: 'manage', alone: 4, into: 'sell' },
  { id: 'follow', alone: 4, into: 'prospect' },
  { id: 'sell', alone: 2, into: 'prospect' },
];

/**
 * `kept`: starting spaces of an already arranged menu. They stay as long as they have two pages, or someone added
 * something to them (`filled`).
 */
export function defaultSpaces(
  pages: readonly SpacePage[],
  kept?: readonly SpaceCategory[],
  filled: ReadonlySet<string> = new Set(),
): Space[] {
  const members = new Map(SPACE_CATEGORIES.map((id) => [id, new Set<string>()]));
  for (const { key, categories } of pages)
    for (const category of categories) members.get(category)!.add(key);
  for (const { id, alone, into } of GROUPING) {
    const mine = members.get(id)!;
    const least = kept ? (!kept.includes(id) ? Infinity : filled.has(id) ? 0 : 2) : alone;
    if (mine.size >= least) continue;
    for (const key of mine) members.get(into)!.add(key);
    members.delete(id);
  }
  return [...members]
    .map(([id, keys]) => ({ id, keys: pages.map(({ key }) => key).filter((key) => keys.has(key)) }))
    .filter(({ id, keys }) => keys.length || filled.has(id));
}

/* ---- Choices on top of a layout -------------------------------------------------------------------------------------- */

/** What the choices do not know yet (a module just added) stays after the same neighbor */
function follow(base: readonly string[], picks: readonly Place[] = []): string[] {
  const chosen = new Map(picks.map((pick) => [pick.key, pick]));
  const order = picks.filter(({ key, added }) => added || base.includes(key)).map(({ key }) => key);
  base.forEach((key, index) => {
    if (chosen.has(key)) return;
    order.splice(index ? order.indexOf(base[index - 1]!) + 1 : 0, 0, key);
  });
  return order.filter((key) => !chosen.get(key)?.removed);
}

/** The reverse: what to remember to go from `base` to `next`. Nothing if nothing changed. */
function picksFor(
  base: readonly string[],
  next: readonly string[],
  before: readonly Place[] = [],
): Place[] {
  const picks: Place[] = next.map((key) => (base.includes(key) ? { key } : { key, added: true }));
  const putBack = (pick: Place, neighbour: string | undefined) =>
    picks.splice(picks.findIndex(({ key }) => key === neighbour) + 1, 0, pick);
  base.forEach((key, index) => {
    if (!next.includes(key)) putBack({ key, removed: true }, base[index - 1]);
  });
  // Absent from here (disabled module, restricted page): its place and its removal wait for it
  before.forEach((pick, index) => {
    if (!pick.added && !picks.some(({ key }) => key === pick.key))
      putBack(pick, before[index - 1]?.key);
  });
  return picks.length === base.length &&
    picks.every(({ key, removed }, index) => key === base[index] && !removed)
    ? []
    : picks;
}

const asPick = ({ id, added, removed }: SpaceChoice): Place => ({
  key: id,
  ...(added && { added }),
  ...(removed && { removed }),
});

export function applyChoices(
  base: readonly Space[],
  choices: readonly SpaceChoice[] = [],
): Space[] {
  const order = follow(
    base.map(({ id }) => id),
    choices.map(asPick),
  );
  return order.map((id) => {
    const from = base.find((space) => space.id === id);
    const {
      items,
      added: _,
      removed: __,
      ...fields
    } = choices.find((one) => one.id === id) ?? { id };
    return { ...from, ...fields, keys: follow(from?.keys ?? [], items) };
  });
}

/** What is remembered when `base` has become `next`. `before`: the previous choices, for what is not on screen. */
export function choicesOf(
  base: readonly Space[],
  next: readonly Space[],
  before: readonly SpaceChoice[] = [],
): SpaceChoice[] {
  const found = <T extends { id: string }>(list: readonly T[], id: string) =>
    list.find((one) => one.id === id);
  const fieldsOf = (space: Space): SpaceChoice => {
    const from = found(base, space.id);
    const { keys, ...fields } = space;
    const changed = Object.fromEntries(
      Object.entries(fields).filter(
        ([name, value]) =>
          value !== undefined &&
          JSON.stringify(value) !== JSON.stringify(from?.[name as keyof Space]),
      ),
    );
    const items = picksFor(from?.keys ?? [], keys, found(before, space.id)?.items);
    return { ...changed, id: space.id, ...(items.length && { items }) };
  };
  const ids = picksFor(
    base.map(({ id }) => id),
    next.map(({ id }) => id),
    before.map(asPick),
  );
  const order = ids.length ? ids : base.map(({ id }): Place => ({ key: id }));
  const choices = order.map(({ key, added, removed }): SpaceChoice => {
    const space = found(next, key);
    // Removed, or absent from here: what had been filed there is kept as is
    if (!space) return { ...found(before, key), id: key, ...(removed && { removed }) };
    return { ...fieldsOf(space), ...(added && { added }) };
  });
  return ids.length || choices.some((choice) => Object.keys(choice).length > 1) ? choices : [];
}

/* ---- A person's menu ---------------------------------------------------------------------------------------------------- */

export const isFor = (
  { audience }: Pick<Space, 'audience'>,
  { id, role }: { id: number; role: UserRole },
): boolean => !audience || audience.roles.includes(role) || audience.users.includes(id);

export interface Menu {
  base: SpaceCategory[];
  /** Before the choices of the person arranging: that is what we compare against when saving */
  before: Space[];
  spaces: Space[];
}

/** `person` absent: the team's menu, restricted spaces included */
export function menuOf(
  pages: readonly SpacePage[],
  { team, mine }: { team?: SpacesLayout | null; mine?: SpacesLayout | null },
  person?: { id: number; role: UserRole },
): Menu {
  const layers = [team, person && mine].filter((layer): layer is SpacesLayout => !!layer);
  const filled = new Set(
    layers.flatMap(({ spaces }) =>
      spaces.filter(({ items }) => items?.some(({ added }) => added)).map(({ id }) => id),
    ),
  );
  const start = defaultSpaces(pages, layers[0]?.base, filled);
  const base = SPACE_CATEGORIES.filter((id) => start.some((space) => space.id === id));
  const shared = applyChoices(start, team?.spaces);
  if (!person) return { base: layers[0]?.base ?? base, before: start, spaces: shared };
  const before = shared.filter((space) => isFor(space, person));
  return { base: layers[0]?.base ?? base, before, spaces: applyChoices(before, mine?.spaces) };
}

/** Space to show for a page: the current one if it contains it, otherwise the first that has it */
export const spaceWith = <T extends { id: string; keys: readonly string[] }>(
  spaces: readonly T[],
  key: string,
  current?: string | null,
): T | null => {
  const holders = spaces.filter(({ keys }) => keys.includes(key));
  return holders.find(({ id }) => id === current) ?? holders[0] ?? null;
};

/** A page's key from its address: /sales/contracts → sales.contracts */
export const pageKey = (to: string): string => to.slice(1).replaceAll('/', '.');
/** Page open at this address: /sales/contracts/12 is in Contracts, not in Sales */
export function pageAt<T extends { to: string }>(pages: readonly T[], path: string): T | null {
  return pages
    .filter(({ to }) => path === to || path.startsWith(`${to}/`))
    .reduce<T | null>(
      (best, page) => (best && best.to.length >= page.to.length ? best : page),
      null,
    );
}

/* ---- The previous menu ---------------------------------------------------------------------------------------------------- */

/** A list of entries, and separately the Sales pages */
export interface OldMenu {
  nav?: LayoutEntry[];
  sales?: LayoutEntry[];
}

/**
 * The order, names and hidden items, carried over to spaces. A chosen spot that makes no sense in a space has no effect
 * there: so the same order is given to all of them. `start`: the starting spaces; `shown`: what the team shows, to keep
 * what someone had put back on their side.
 */
export function fromOldMenu(
  { nav, sales }: OldMenu,
  pages: readonly SpacePage[],
  start: readonly Space[],
  shown: readonly Space[] = start,
): SpacesLayout | null {
  if (!nav && !sales) return null;
  const isShown = (key: string) => shown.some(({ keys }) => keys.includes(key));
  const section = nav?.find(({ key }) => key === 'sales');
  const listed = (sales ?? []).map((entry) => ({ ...entry, key: `sales.${entry.key}` }));
  // Sales was hidden as a block: its never-arranged pages leave with it, or come back with it
  const others = pages.filter(
    ({ key }) => key.startsWith('sales.') && !listed.some((entry) => entry.key === key),
  );
  const whole =
    section &&
    (section.hidden || !pages.some(({ key }) => key.startsWith('sales.') && isShown(key)));
  const saleEntries: LayoutEntry[] = [
    ...listed,
    ...(whole ? others.map(({ key }) => ({ key })) : []),
  ].map((entry) => (section?.hidden ? { ...entry, hidden: true } : entry));
  const entries = nav
    ? nav.flatMap((entry) => (entry.key === 'sales' ? saleEntries : [entry]))
    : saleEntries;
  const places = entries.filter(({ key }) => !ALWAYS_REACHABLE.includes(key) || key === 'clients');
  const itemsOf = (space: Space | undefined): SpaceItem[] =>
    places.map(({ key, hidden }) => {
      if (hidden && key !== 'clients') return { key, removed: true };
      return space?.keys.includes(key) && !isShown(key) ? { key, added: true } : { key };
    });
  const at = (key: string) => nav?.findIndex((entry) => entry.key === key) ?? -1;
  const salesFirst = at('sales') >= 0 && at('sales') < at('clients');
  const all: SpaceCategory[] = salesFirst
    ? ['sell', 'prospect', 'follow', 'manage']
    : [...SPACE_CATEGORIES];
  // The menu itself was never arranged: the order of the spaces is left to the team
  const order = nav
    ? all
    : all.filter((id) =>
        start.some(
          (space) => space.id === id && space.keys.some((key) => key.startsWith('sales.')),
        ),
      );
  return {
    base: SPACE_CATEGORIES.filter((id) => start.some((space) => space.id === id)),
    spaces: order.map((id) => ({
      id,
      ...(id === 'sell' && section?.label && { label: section.label }),
      items: itemsOf(start.find((space) => space.id === id)),
    })),
    pages: entries.flatMap(({ key, label }) => (label ? [{ key, label }] : [])),
  };
}
