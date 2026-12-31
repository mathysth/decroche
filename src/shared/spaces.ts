/**
 * Le menu en espaces de travail. Les pages arrivent rangées par sujet ; l'équipe change ce rangement, puis chacun le sien
 * par-dessus. On ne garde que ce qui a été choisi : un module qui arrive prend sa place chez tout le monde, et un module
 * éteint retrouve la sienne à son retour. Fonctions pures, testées dans spaces.spec.ts.
 */
import type { UserRole } from './accounts.js';
import type { LayoutEntry } from './layout.js';

/** Sujets qu'un module peut nommer dans son manifeste : prospecter, suivre, vendre, piloter */
export const SPACE_CATEGORIES = ['prospect', 'follow', 'sell', 'manage'] as const;
export type SpaceCategory = (typeof SPACE_CATEGORIES)[number];

/** Une page du menu, vue d'ici : sa clé, et les espaces de départ où elle va */
export interface SpacePage {
  key: string;
  categories: readonly SpaceCategory[];
}

/** Pour qui l'équipe garde un espace. Cela range le menu : ce n'est pas un droit d'accès. */
export interface SpaceAudience {
  roles: UserRole[];
  users: number[];
}

export interface Space {
  /** Un sujet pour un espace de départ, « own-… » pour un espace créé */
  id: string;
  label?: string;
  icon?: string;
  /** Page qui s'ouvre avec lui ; null : la dernière ouverte */
  home?: string | null;
  audience?: SpaceAudience;
  keys: string[];
}

/** Une place choisie. `added` : absente du rangement d'avant ; `removed` : enlevée de celui-ci. */
interface Place {
  key: string;
  added?: true;
  removed?: true;
}
export type SpaceItem = Place;
/** Ce qu'on a changé dans un espace ; ce qui manque suit le rangement d'avant */
export interface SpaceChoice extends Omit<Space, 'keys'> {
  added?: true;
  removed?: true;
  items?: SpaceItem[];
}
/** Nom et icône d'une page, les mêmes dans tous ses espaces */
export interface PageChoice {
  key: string;
  label?: string;
  icon?: string;
}
export interface SpacesLayout {
  /** Espaces de départ au moment du choix : un module de plus ne redécoupe pas un menu déjà rangé */
  base: SpaceCategory[];
  spaces: SpaceChoice[];
  pages: PageChoice[];
}

export const SPACES_MAX = 20;
/** Ceux de l'équipe qu'on a enlevés chez soi sont retenus aussi */
export const SPACE_CHOICES_MAX = 80;
export const SPACE_ID = /^(?:prospect|follow|sell|manage|own-[a-z0-9]{6,20})$/;
export const ICON_NAME = /^[a-z][a-zA-Z]{0,29}$/;
/** Pages dont on ne peut pas perdre le chemin : le menu y mène toujours, rangées ou non */
const ALWAYS_REACHABLE = ['clients', 'settings'];

/* ---- Espaces de départ --------------------------------------------------------------------------------------------- */

/** Un espace de départ naît à partir de `alone` pages ; en dessous, elles vont dans `into` */
const GROUPING: readonly { id: SpaceCategory; alone: number; into: SpaceCategory }[] = [
  { id: 'manage', alone: 4, into: 'sell' },
  { id: 'follow', alone: 4, into: 'prospect' },
  { id: 'sell', alone: 2, into: 'prospect' },
];

/**
 * `kept` : espaces de départ d'un menu déjà rangé. Ils restent tant qu'ils ont deux pages, ou que quelqu'un y a ajouté
 * quelque chose (`filled`).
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

/* ---- Des choix par-dessus un rangement ------------------------------------------------------------------------------- */

/** Ce que les choix ne connaissent pas encore (un module qu'on vient d'ajouter) reste après le même voisin */
function follow(base: readonly string[], picks: readonly Place[] = []): string[] {
  const chosen = new Map(picks.map((pick) => [pick.key, pick]));
  const order = picks.filter(({ key, added }) => added || base.includes(key)).map(({ key }) => key);
  base.forEach((key, index) => {
    if (chosen.has(key)) return;
    order.splice(index ? order.indexOf(base[index - 1]!) + 1 : 0, 0, key);
  });
  return order.filter((key) => !chosen.get(key)?.removed);
}

/** L'inverse : ce qu'il faut retenir pour passer de `base` à `next`. Rien si rien n'a changé. */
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
  // Absent d'ici (module éteint, page réservée) : sa place et son retrait l'attendent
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

/** Ce qu'on retient quand `base` est devenu `next`. `before` : les choix d'avant, pour ce qui n'est pas à l'écran. */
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
    // Enlevé, ou absent d'ici : ce qu'on y avait rangé est gardé tel quel
    if (!space) return { ...found(before, key), id: key, ...(removed && { removed }) };
    return { ...fieldsOf(space), ...(added && { added }) };
  });
  return ids.length || choices.some((choice) => Object.keys(choice).length > 1) ? choices : [];
}

/* ---- Le menu d'une personne --------------------------------------------------------------------------------------------- */

export const isFor = (
  { audience }: Pick<Space, 'audience'>,
  { id, role }: { id: number; role: UserRole },
): boolean => !audience || audience.roles.includes(role) || audience.users.includes(id);

export interface Menu {
  base: SpaceCategory[];
  /** Avant les choix de celui qui range : c'est à lui qu'on compare pour enregistrer */
  before: Space[];
  spaces: Space[];
}

/** `person` absente : le menu de l'équipe, espaces réservés compris */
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

/** Espace à montrer pour une page : celui où on est s'il la contient, sinon le premier qui l'a */
export const spaceWith = <T extends { id: string; keys: readonly string[] }>(
  spaces: readonly T[],
  key: string,
  current?: string | null,
): T | null => {
  const holders = spaces.filter(({ keys }) => keys.includes(key));
  return holders.find(({ id }) => id === current) ?? holders[0] ?? null;
};

/** Clé d'une page d'après son adresse : /sales/contracts → sales.contracts */
export const pageKey = (to: string): string => to.slice(1).replaceAll('/', '.');
/** Page ouverte à cette adresse : /sales/contracts/12 est dans Contrats, pas dans Ventes */
export function pageAt<T extends { to: string }>(pages: readonly T[], path: string): T | null {
  return pages
    .filter(({ to }) => path === to || path.startsWith(`${to}/`))
    .reduce<T | null>(
      (best, page) => (best && best.to.length >= page.to.length ? best : page),
      null,
    );
}

/* ---- Le menu d'avant ------------------------------------------------------------------------------------------------------ */

/** Une liste d'entrées, et à part les pages de Ventes */
export interface OldMenu {
  nav?: LayoutEntry[];
  sales?: LayoutEntry[];
}

/**
 * L'ordre, les noms et ce qui était caché, passés aux espaces. Une place choisie qui n'a pas de sens dans un espace y est
 * sans effet : le même ordre est donc donné à tous. `start` : les espaces de départ ; `shown` : ce que l'équipe montre,
 * pour garder ce que quelqu'un avait remis chez lui.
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
  // Ventes se cachait d'un bloc : ses pages jamais rangées partent avec elle, ou reviennent avec elle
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
  // Le menu lui-même n'a jamais été rangé : l'ordre des espaces reste à l'équipe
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
