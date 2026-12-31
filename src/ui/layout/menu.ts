/**
 * Le menu : les pages du noyau et des modules allumés, rangées en espaces (shared/spaces.ts), et l'espace où on est. Le
 * menu à gauche, la page « Tout », la recherche ⌘K et ce qui range lisent tous ce fichier.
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
  /** Le nom choisi, ou celui de départ */
  label: string;
  original: string;
  icon: IconName;
  originalIcon: IconName;
  categories: readonly SpaceCategory[];
  /** Autres mots qui y mènent dans la recherche */
  words: string;
  busy?: () => string | null;
  /** Ce qui attend, écrit à côté du nom */
  count?: () => number;
  adminOnly?: boolean;
  shown?: () => boolean;
}
export interface MenuSpace extends Space {
  name: string;
  glyph: IconName;
  /** Ses pages, dans l'ordre, sans celles que la personne n'a pas ici */
  pages: MenuPage[];
}

export const CATEGORIES: Record<SpaceCategory, { label: string; icon: IconName }> = {
  prospect: { label: tr('Prospection'), icon: 'target' },
  follow: { label: tr('Suivi'), icon: 'heart' },
  sell: { label: tr('Ventes'), icon: 'euro' },
  manage: { label: tr('Pilotage'), icon: 'chart' },
};
export const ALL_ROOT = '/all';
export const ARRANGE_ROOT = '/menu';
/** Espaces en bas d'un téléphone ; les autres sont dans « Tout » */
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
    words: tr('aujourd’hui à faire conversations'),
    count: () => dueCount.value,
  },
  {
    key: 'agenda',
    to: '/agenda',
    label: tr('Agenda'),
    icon: 'calendar',
    categories: ['prospect', 'follow'],
    words: tr('rendez-vous aujourd’hui demain semaine prévu'),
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
              words: `${tr('Ventes')} ${hint} ${words}`,
              adminOnly,
            }),
          ),
    )
    .map((page) => ({ words: '', ...page, original: page.label, originalIcon: page.icon }));
});
/** Pour ranger le menu de l'équipe, un administrateur voit tout ce qui est allumé ; sinon, ce qui sert à la personne */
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

/* ---- Espaces ---------------------------------------------------------------------------------------------------------- */
const person = () => ({ id: me.value?.id ?? 0, role: me.value?.role ?? ('sales' as const) });

/** Les choix d'un propriétaire. Tant qu'il n'a pas touché aux espaces, ceux de son menu d'avant. */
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
    name: space.label ?? start?.label ?? tr('Espace'),
    glyph: isIcon(space.icon) ? space.icon : (start?.icon ?? 'briefcase'),
    pages: space.keys.flatMap((key) => pages.find((page) => page.key === key) ?? []),
  };
}

export const pages = computed(() => pagesFor('mine'));
/** Un espace vide ne sert à rien dans le menu ; on le voit en rangeant */
export const spaces = computed(() =>
  menuFor('mine')
    .spaces.map((space) => described(space, pages.value))
    .filter((space) => space.pages.length),
);
/** Dans aucun espace : un module qui n'a pas dit où aller, ou ce qu'on a enlevé partout */
export const loose = computed(() =>
  pages.value.filter(({ key }) => !spaces.value.some((space) => space.keys.includes(key))),
);
export const spacesOf = (key: string) => spaces.value.filter(({ keys }) => keys.includes(key));
/** Réglages a pu être renommé dans le menu d'avant */
export const settingsLabel = computed(
  () =>
    [layoutOf('team'), layoutOf('mine')]
      .flatMap((layout) => layout?.pages ?? [])
      .findLast(({ key }) => key === 'settings')?.label ?? tr('Réglages'),
);

/* ---- Où on est -------------------------------------------------------------------------------------------------------- */
const STORAGE = 'decroche.space';
/** Le temps de l'onglet : l'espace ouvert, et la dernière page vue dans chacun */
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
/** Aucun dans Réglages, dans « Tout », ou sur une page qui n'est rangée nulle part */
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
/** À chaque adresse : la page ouverte n'est plus nouvelle, et son espace s'en souvient */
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
/** La page choisie pour lui, sinon la dernière qu'on y a vue, sinon la première */
export function doorOf({ id, home, pages: inside }: MenuSpace): string {
  const page =
    inside.find(({ key }) => key === home) ??
    inside.find(({ key }) => key === last.value[id]) ??
    inside[0]!;
  return page.to;
}

/* ---- Nouveau ------------------------------------------------------------------------------------------------------------ */
export const isNew = (key: string): boolean => {
  const { seen } = layouts.value.mine;
  return !!seen && !seen.includes(key);
};
/** La première fois, rien n'est nouveau : seulement ce qui arrivera ensuite */
export function startSeen(): void {
  if (!layouts.value.mine.seen) saveSeen(pages.value.map(({ key }) => key));
}
