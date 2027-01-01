/** Arrange the menu, for the team or for yourself: each action is saved right away, and undone with one click */
import { tr } from '../../../shared/i18n';
import type { LayoutOwner } from '../../../shared/layout';
import {
  choicesOf,
  SPACES_MAX,
  type PageChoice,
  type Space,
  type SpacesLayout,
} from '../../../shared/spaces';
import type { MenuItem } from '../../components/ui/UiMenu.vue';
import { toast } from '../../feedback';
import { saveSpaces } from '../arrangement';
import { described, layoutOf, menuFor, pagesFor, type MenuPage } from '../menu';

/** All spaces, including empty ones or those reserved for others */
export function spacesToArrange(owner: LayoutOwner) {
  const pages = pagesFor(owner);
  return menuFor(owner).spaces.map((space) => described(space, pages));
}

function save(owner: LayoutOwner, next: SpacesLayout | null, said?: string): void {
  const before = layoutOf(owner);
  void saveSpaces(owner, next);
  if (said)
    toast(said, 'ok', undefined, {
      label: tr('Annuler'),
      run: () => void saveSpaces(owner, before),
    });
}

/** `change` receives a copy of the spaces and returns the next ones */
export function arrangeSpaces(
  owner: LayoutOwner,
  change: (spaces: Space[]) => Space[],
  said?: string,
): void {
  const { base, before, spaces } = menuFor(owner);
  const choices = layoutOf(owner);
  const next = change(spaces.map((space) => ({ ...space, keys: [...space.keys] })));
  save(
    owner,
    { base, spaces: choicesOf(before, next, choices?.spaces), pages: choices?.pages ?? [] },
    said,
  );
}
export const changeSpace = (
  owner: LayoutOwner,
  id: string,
  fields: Partial<Omit<Space, 'id'>>,
  said?: string,
): void =>
  arrangeSpaces(
    owner,
    (spaces) => spaces.map((space) => (space.id === id ? { ...space, ...fields } : space)),
    said,
  );
export const resetSpaces = (owner: LayoutOwner, said: string): void => save(owner, null, said);

export const canAddSpace = (owner: LayoutOwner): boolean =>
  menuFor(owner).spaces.length < SPACES_MAX;
export function addSpace(owner: LayoutOwner, fields: Omit<Space, 'id'>): void {
  const id = `own-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
  arrangeSpaces(owner, (spaces) => [...spaces, { ...fields, id }]);
}

/**
 * Puts `key` in a space, in front of `before` or at the end, and removes it from `from`. Already there: it changes
 * position.
 */
export function placePage(
  owner: LayoutOwner,
  key: string,
  { from, to, before }: { from?: string; to: string; before?: string | null },
  said?: string,
): void {
  arrangeSpaces(
    owner,
    (spaces) =>
      spaces.map((space) => {
        if (space.id !== to && space.id !== from) return space;
        const keys = space.keys.filter((other) => other !== key);
        if (space.id !== to) return { ...space, keys };
        const at = before ? keys.indexOf(before) : -1;
        keys.splice(at < 0 ? keys.length : at, 0, key);
        return { ...space, keys };
      }),
    said,
  );
}
export const takeOut = (owner: LayoutOwner, page: MenuPage, space: { id: string; name: string }) =>
  arrangeSpaces(
    owner,
    (spaces) =>
      spaces.map((one) =>
        one.id === space.id ? { ...one, keys: one.keys.filter((key) => key !== page.key) } : one,
      ),
    tr('{name} n’est plus dans {space}', { name: page.label, space: space.name }),
  );
export function moveSpace(owner: LayoutOwner, id: string, before: string | null): void {
  arrangeSpaces(owner, (spaces) => {
    const moved = spaces.find((space) => space.id === id)!;
    const others = spaces.filter((space) => space !== moved);
    const at = others.findIndex((space) => space.id === before);
    others.splice(at < 0 ? others.length : at, 0, moved);
    return others;
  });
}

/** The name and icon of a page, everywhere it is. Those from before this choice: it follows them again. */
export function dressPage(
  owner: LayoutOwner,
  page: MenuPage,
  fields: Omit<PageChoice, 'key'>,
): void {
  const { base, before, spaces } = menuFor(owner);
  const choices = layoutOf(owner);
  const { key } = page;
  const from = owner === 'mine' ? pagesFor('team').find((other) => other.key === key) : undefined;
  const label = fields.label !== (from?.label ?? page.original) ? fields.label : undefined;
  const own: PageChoice = {
    key,
    ...(label && { label }),
    ...(fields.icon && { icon: fields.icon }),
  };
  save(owner, {
    base,
    spaces: choices?.spaces ?? choicesOf(before, spaces),
    pages: [
      ...(choices?.pages ?? []).filter((other) => other.key !== key),
      ...(own.label || own.icon ? [own] : []),
    ],
  });
}

/** The spaces of a page, checked: a click adds it or removes it. `put:` before the identifier. */
export const spaceChoices = (owner: LayoutOwner, page: MenuPage): MenuItem[] => [
  ...spacesToArrange(owner).map(({ id, name, glyph, keys }) => ({
    key: `put:${id}`,
    label: name,
    icon: glyph,
    on: keys.includes(page.key),
  })),
  { key: 'new', label: tr('Nouvel espace'), icon: 'plus', separated: true },
];
export function chooseIn(owner: LayoutOwner, page: MenuPage, id: string): void {
  const space = spacesToArrange(owner).find((one) => one.id === id)!;
  if (space.keys.includes(page.key)) takeOut(owner, page, space);
  else
    placePage(
      owner,
      page.key,
      { to: id },
      tr('{name} est dans {space}', { name: page.label, space: space.name }),
    );
}
