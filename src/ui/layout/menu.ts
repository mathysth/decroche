/**
 * The menu: the pages of the core and of the enabled modules, arranged in spaces (shared/spaces.ts), and the space you
 * are in. The left menu, the “All” page, the ⌘K search and the arranging tools all read this file.
 */
import { computed, ref } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter, type LayoutOwner } from '../../shared/layout';
import {
  fromOldMenu,
  defaultSpaces,
  menuOf,
  pageAt,
  pageKey,
  spaceWith,
  type Menu,
  type Space,
  type SpaceCategory,
  type SpacesLayout,
} from '../../shared/spaces';
import { dueCount } from '../clients/inbox';
import { isIcon, type IconName } from '../components/Icon.vue';
import { navPages } from '../modules/registry';
import { salesPages } from '../sales/pages';
import { isAdmin, me } from '../session';
import { layouts, saveSeen } from './arrangement';

export interface MenuPage {
  key: string;
  to: string;
  /** The chosen name, or the original one */
  label: string;
  original: string;
  icon: IconName;
  originalIcon: IconName;
  categories: readonly SpaceCategory[];
  /** Other words that lead there in search */
  words: string;
  busy?: () => string | null;
  /** What is waiting, written next to the name */
  count?: () => number;
  adminOnly?: boolean;
  shown?: () => boolean;
}
export interface MenuSpace extends Space {
  name: string;
  glyph: IconName;
  /** Its pages, in order, without those the person doesn't have here */
  pages: MenuPage[];
}

export const CATEGORIES: Record<SpaceCategory, { label: string; icon: IconName }> = {
  prospect: { label: tr('Prospecting'), icon: 'target' },
  follow: { label: tr('Follow-up'), icon: 'heart' },
  sell: { label: tr('Sales'), icon: 'euro' },
  manage: { label: tr('Insights'), icon: 'chart' },
};
export const ALL_ROOT = '/all';
export const ARRANGE_ROOT = '/menu';
/** Spaces at the bottom of a phone; the others are in “All” */
export const PHONE_SPACES = 4;

/* ---- Pages ------------------------------------------------------------------------------------------------------------ */
type Raw = Omit<MenuPage, 'original' | 'originalIcon' | 'words'> & { words?: string };
const CORE: Raw[] = [
  {
    key: 'clients',
    to: '/clients',
    label: tr('Clients'),
    icon: 'message',
    categories: ['prospect', 'follow'],
    words: tr('today to do inbox conversations leads prospects'),
    count: () => dueCount.value,
  },
  {
    key: 'agenda',
    to: '/agenda',
    label: tr('Calendar'),
    icon: 'calendar',
    categories: ['prospect', 'follow'],
    words: tr('meeting appointment today tomorrow week planned'),
  },
];

const allPages = computed<MenuPage[]>(() => {
  const sales = { key: 'sales', to: '', label: '', icon: 'euro' as const, categories: [] };
  const places = insertAfter<Raw & { after?: string | readonly string[] }>(
    [...CORE, sales],
    navPages.value.map(({ category, ...page }) => ({
      ...page,
      key: pageKey(page.to),
      categories: category ? [category] : [],
    })),
  );
  return places
    .flatMap((page): Raw[] =>
      page.key !== 'sales'
        ? [page]
        : salesPages.value.map(
            ({ to, label, hint = '', words = '', icon, category, adminOnly }) => ({
              key: pageKey(to),
              to,
              label,
              icon: icon ?? 'euro',
              categories: [category ?? 'sell'],
              words: `${tr('Sales')} ${hint} ${words}`,
              adminOnly,
            }),
          ),
    )
    .map((page) => ({ words: '', ...page, original: page.label, originalIcon: page.icon }));
});
/** To arrange the team's menu, an administrator sees everything that is enabled; otherwise, what the person uses */
export const pagesFor = (owner: LayoutOwner): MenuPage[] => {
  const owners: LayoutOwner[] = owner === 'team' ? ['team'] : ['team', 'mine'];
  const choices = owners.flatMap((one) => layoutOf(one)?.pages ?? []);
  return available(owner).map((page) => {
    const own = choices.filter(({ key }) => key === page.key);
    const icon = own.findLast((choice) => choice.icon)?.icon;
    return {
      ...page,
      label: own.findLast((choice) => choice.label)?.label ?? page.label,
      icon: isIcon(icon) ? icon : page.icon,
    };
  });
};
const available = (owner: LayoutOwner) =>
  owner === 'team'
    ? allPages.value
    : allPages.value.filter(
        ({ adminOnly, shown }) => (!adminOnly || isAdmin.value) && (shown?.() ?? true),
      );

/* ---- Spaces ----------------------------------------------------------------------------------------------------------- */
const person = () => ({ id: me.value?.id ?? 0, role: me.value?.role ?? ('sales' as const) });

/** An owner's choices. As long as they haven't touched the spaces, those of their previous menu. */
export function layoutOf(owner: LayoutOwner): SpacesLayout | null {
  const { spaces, nav, sales } = layouts.value[owner];
  if (spaces) return spaces;
  const pages = available(owner);
  const start = defaultSpaces(pages);
  return owner === 'team'
    ? fromOldMenu({ nav, sales }, pages, start)
    : fromOldMenu({ nav, sales }, pages, start, menuOf(pages, { team: layoutOf('team') }).spaces);
}
export const menuFor = (owner: LayoutOwner): Menu =>
  menuOf(
    available(owner),
    { team: layoutOf('team'), mine: layoutOf('mine') },
    owner === 'mine' ? person() : undefined,
  );

export function described(space: Space, pages: readonly MenuPage[]): MenuSpace {
  const start = CATEGORIES[space.id as SpaceCategory];
  return {
    ...space,
    name: space.label ?? start?.label ?? tr('Space'),
    glyph: isIcon(space.icon) ? space.icon : (start?.icon ?? 'briefcase'),
    pages: space.keys.flatMap((key) => pages.find((page) => page.key === key) ?? []),
  };
}

export const pages = computed(() => pagesFor('mine'));
/** An empty space is useless in the menu; it shows when arranging */
export const spaces = computed(() =>
  menuFor('mine')
    .spaces.map((space) => described(space, pages.value))
    .filter((space) => space.pages.length),
);
/** In no space: a module that didn't say where to go, or what was removed everywhere */
export const loose = computed(() =>
  pages.value.filter(({ key }) => !spaces.value.some((space) => space.keys.includes(key))),
);
export const spacesOf = (key: string) => spaces.value.filter(({ keys }) => keys.includes(key));
/** Settings may have been renamed in the previous menu */
export const settingsLabel = computed(
  () =>
    [layoutOf('team'), layoutOf('mine')]
      .flatMap((layout) => layout?.pages ?? [])
      .findLast(({ key }) => key === 'settings')?.label ?? tr('Settings'),
);

/* ---- Where you are ---------------------------------------------------------------------------------------------------- */
const STORAGE = 'decroche.space';
/** For the life of the tab: the open space, and the last page seen in each */
const kept = ((): { id: string | null; last: Record<string, string> } => {
  try {
    return { id: null, last: {}, ...JSON.parse(sessionStorage.getItem(STORAGE) ?? '{}') };
  } catch {
    return { id: null, last: {} };
  }
})();
const chosen = ref<string | null>(kept.id);
const last = ref<Record<string, string>>({ ...kept.last });
const path = ref('');

export const openPage = computed(() => pageAt(pages.value, path.value));
/** None in Settings, in “All”, or on a page that isn't arranged anywhere */
export const openSpace = computed(() =>
  openPage.value ? spaceWith(spaces.value, openPage.value.key, chosen.value) : null,
);

export function chooseSpace(id: string): void {
  chosen.value = id;
  remember();
}
function remember(): void {
  sessionStorage.setItem(STORAGE, JSON.stringify({ id: chosen.value, last: last.value }));
}
/** On each address: the open page is no longer new, and its space remembers it */
export function visit(to: string): void {
  path.value = to;
  const page = openPage.value;
  if (!page) return;
  if (isNew(page.key)) saveSeen([page.key]);
  const space = openSpace.value;
  if (!space) return;
  last.value = { ...last.value, [space.id]: page.key };
  chooseSpace(space.id);
}
/** The page chosen for it, otherwise the last one seen there, otherwise the first */
export function doorOf({ id, home, pages: inside }: MenuSpace): string {
  const page =
    inside.find(({ key }) => key === home) ??
    inside.find(({ key }) => key === last.value[id]) ??
    inside[0]!;
  return page.to;
}

/* ---- New ---------------------------------------------------------------------------------------------------------------- */
export const isNew = (key: string): boolean => {
  const { seen } = layouts.value.mine;
  return !!seen && !seen.includes(key);
};
/** The first time, nothing is new: only what arrives afterwards */
export function startSeen(): void {
  if (!layouts.value.mine.seen) saveSeen(pages.value.map(({ key }) => key));
}
