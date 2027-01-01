import { describe, expect, it } from 'vitest';

import {
  applyChoices,
  choicesOf,
  defaultSpaces,
  fromOldMenu,
  isFor,
  menuOf,
  pageAt,
  pageKey,
  spaceWith,
  type Space,
  type SpacePage,
  type SpacesLayout,
} from './spaces.js';

const page = (key: string, ...categories: SpacePage['categories']): SpacePage => ({
  key,
  categories,
});
const CORE = [
  page('clients', 'prospect', 'follow'),
  page('agenda', 'prospect', 'follow'),
  page('sales.deals', 'sell'),
];
const PAGES = [
  page('clients', 'prospect', 'follow'),
  page('find', 'prospect'),
  page('inbox', 'follow'),
  page('agenda', 'prospect', 'follow'),
  page('sales.deals', 'sell'),
  page('sales.contracts', 'sell'),
  page('sales.expenses', 'manage'),
  page('sales.calls', 'manage'),
];
const FOLLOW = [page('support', 'follow'), page('reviews', 'follow')];
const shape = (spaces: readonly Space[]) =>
  Object.fromEntries(spaces.map(({ id, keys }) => [id, keys]));
/** What the interface does: read, change, remember */
const arranged = (
  pages: readonly SpacePage[],
  change: (spaces: Space[]) => Space[],
  layers: { team?: SpacesLayout; mine?: SpacesLayout } = {},
  person?: { id: number; role: 'admin' | 'sales' },
): SpacesLayout => {
  const { base, before, spaces } = menuOf(pages, layers, person);
  const own = person ? layers.mine : layers.team;
  return {
    base,
    spaces: choicesOf(before, change(structuredClone(spaces)), own?.spaces),
    pages: own?.pages ?? [],
  };
};
const without = (key: string, id: string) => (spaces: Space[]) =>
  spaces.map((space) =>
    space.id === id ? { ...space, keys: space.keys.filter((other) => other !== key) } : space,
  );
const LINA = { id: 2, role: 'sales' as const };

describe('defaultSpaces', () => {
  it('sorts by subject, in menu order', () => {
    expect(shape(defaultSpaces(PAGES))).toEqual({
      prospect: ['clients', 'find', 'inbox', 'agenda'],
      sell: ['sales.deals', 'sales.contracts', 'sales.expenses', 'sales.calls'],
    });
  });
  it('makes only one space when there are few modules', () => {
    expect(shape(defaultSpaces(CORE))).toEqual({ prospect: ['clients', 'agenda', 'sales.deals'] });
  });
  it('opens a space as soon as there is enough to fill it, without emptying it elsewhere', () => {
    const spaces = shape(defaultSpaces([...PAGES, ...FOLLOW]));
    expect(spaces.follow).toEqual(['clients', 'inbox', 'agenda', 'support', 'reviews']);
    expect(spaces.prospect).toEqual(['clients', 'find', 'agenda']);
  });
  it('leaves out a page with no subject', () => {
    expect(Object.values(shape(defaultSpaces([...CORE, page('map')]))).flat()).not.toContain('map');
  });
  it('keeps the spaces of an already arranged menu', () => {
    const spaces = shape(defaultSpaces([...PAGES, ...FOLLOW], ['prospect', 'sell']));
    expect(Object.keys(spaces)).toEqual(['prospect', 'sell']);
    expect(spaces.prospect).toContain('support');
  });
});

describe('applyChoices and choicesOf', () => {
  const base: Space[] = [
    { id: 'prospect', keys: ['clients', 'find', 'agenda'] },
    { id: 'sell', keys: ['sales.deals', 'sales.contracts'] },
  ];
  it('remembers nothing as long as nothing has changed', () => {
    expect(choicesOf(base, base)).toEqual([]);
    expect(applyChoices(base)).toEqual(base);
  });
  it('finds what was arranged: order, names, additions, removals, spaces created and deleted', () => {
    const next: Space[] = [
      { id: 'own-abcdef', label: 'Terrain', icon: 'route', home: 'agenda', keys: ['agenda'] },
      { id: 'prospect', label: 'Dehors', keys: ['agenda', 'clients', 'sales.deals'] },
    ];
    expect(applyChoices(base, choicesOf(base, next))).toEqual(next);
  });
  it('lets an arriving page take its place, after the same neighbor', () => {
    const choices = choicesOf(base, [
      { id: 'prospect', keys: ['agenda', 'clients', 'find'] },
      base[1]!,
    ]);
    const later = [
      { id: 'prospect', keys: ['clients', 'inbox', 'find', 'agenda'] },
      { id: 'sell', keys: ['sales.deals', 'sales.contracts'] },
    ];
    expect(applyChoices(later, choices)[0]?.keys).toEqual(['agenda', 'clients', 'inbox', 'find']);
  });
});

describe('menuOf', () => {
  it('applies each person’s choices on top of the team’s', () => {
    const team = arranged(PAGES, (spaces) =>
      spaces.map((space) => (space.id === 'sell' ? { ...space, label: 'Argent' } : space)),
    );
    const mine = arranged(PAGES, without('find', 'prospect'), { team }, LINA);
    const later = arranged(PAGES, without('sales.calls', 'sell'), { team });
    const { spaces } = menuOf(PAGES, { team: later, mine }, LINA);
    expect(shape(spaces)).toEqual({
      prospect: ['clients', 'inbox', 'agenda'],
      sell: ['sales.deals', 'sales.contracts', 'sales.expenses'],
    });
    expect(spaces[1]?.label).toBe('Argent');
    // Going back to the team's: their own choices go away, nothing else
    expect(shape(menuOf(PAGES, { team: later }, LINA).spaces).prospect).toContain('find');
  });
  it('shows a restricted space only to those it names', () => {
    const team = arranged(PAGES, (spaces) => [
      ...spaces,
      { id: 'own-abcdef', audience: { roles: ['admin'], users: [3] }, keys: ['sales.calls'] },
    ]);
    const seenBy = (person?: { id: number; role: 'admin' | 'sales' }) =>
      menuOf(PAGES, { team }, person).spaces.some(({ id }) => id === 'own-abcdef');
    expect([
      seenBy(LINA),
      seenBy({ id: 3, role: 'sales' }),
      seenBy({ id: 1, role: 'admin' }),
    ]).toEqual([false, true, true]);
    // Whoever arranges for the team sees everything
    expect(seenBy()).toBe(true);
    expect(isFor({}, LINA)).toBe(true);
  });
  it('gives its place, or its removal, back to a module turned on again', () => {
    const last = (spaces: Space[]) =>
      spaces.map((space) =>
        space.id === 'sell'
          ? { ...space, keys: ['sales.deals', 'sales.expenses', 'sales.calls', 'sales.contracts'] }
          : space,
      );
    const team = arranged(PAGES, (spaces) => without('find', 'prospect')(last(spaces)));
    const off = PAGES.filter(({ key }) => !['find', 'sales.contracts'].includes(key));
    // We rearrange while it is turned off
    const later = arranged(off, without('agenda', 'prospect'), { team });
    const { spaces } = menuOf(PAGES, { team: later });
    expect(shape(spaces).sell?.at(-1)).toBe('sales.contracts');
    expect(shape(spaces).prospect).toEqual(['clients', 'inbox']);
  });
  it('keeps a space where something was put, even when its modules are off', () => {
    const team = arranged(PAGES, (spaces) =>
      spaces.map((space) =>
        space.id === 'sell' ? { ...space, keys: [...space.keys, 'find'] } : space,
      ),
    );
    const { spaces } = menuOf([...CORE, page('find', 'prospect')], { team });
    expect(shape(spaces).sell).toEqual(['sales.deals', 'find']);
  });
});

describe('where you are', () => {
  const spaces = [
    { id: 'prospect', keys: ['clients', 'agenda'] },
    { id: 'own-abcdef', keys: ['agenda', 'sales.contracts'] },
  ];
  it('stays in the open space if it has the page, otherwise goes to the first that has it', () => {
    expect(spaceWith(spaces, 'agenda', 'own-abcdef')?.id).toBe('own-abcdef');
    expect(spaceWith(spaces, 'clients', 'own-abcdef')?.id).toBe('prospect');
    expect(spaceWith(spaces, 'agenda')?.id).toBe('prospect');
    expect(spaceWith(spaces, 'find', 'prospect')).toBeNull();
  });
  it('reads the page from the address', () => {
    const pages = [{ to: '/sales' }, { to: '/sales/contracts' }, { to: '/clients' }];
    expect(pageAt(pages, '/sales/contracts/12')?.to).toBe('/sales/contracts');
    expect(pageAt(pages, '/sales/pricing')?.to).toBe('/sales');
    expect(pageAt(pages, '/clientsbis')).toBeNull();
    expect(pageKey('/sales/contracts')).toBe('sales.contracts');
  });
});

describe('fromOldMenu', () => {
  const start = defaultSpaces(PAGES);
  const read = (old: Parameters<typeof fromOldMenu>[0]) =>
    menuOf(PAGES, { team: fromOldMenu(old, PAGES, start) });

  it('does nothing without a previous menu', () => {
    expect(fromOldMenu({}, PAGES, start)).toBeNull();
  });
  it('keeps the order, the names and what was hidden', () => {
    const old = {
      nav: [
        { key: 'sales', label: 'Argent' },
        { key: 'clients' },
        { key: 'agenda', hidden: true },
        { key: 'inbox', label: 'Courrier' },
        { key: 'find' },
        { key: 'settings' },
      ],
      sales: [
        { key: 'contracts' },
        { key: 'deals', label: 'Quotes' },
        { key: 'calls', hidden: true },
      ],
    };
    const { spaces } = read(old);
    expect(spaces.map(({ id }) => id)).toEqual(['sell', 'prospect']);
    expect(spaces[0]?.label).toBe('Argent');
    expect(shape(spaces)).toEqual({
      sell: ['sales.contracts', 'sales.expenses', 'sales.deals'],
      prospect: ['clients', 'inbox', 'find'],
    });
    expect(fromOldMenu(old, PAGES, start)?.pages).toEqual([
      { key: 'sales.deals', label: 'Quotes' },
      { key: 'inbox', label: 'Courrier' },
    ]);
  });
  it('removes all the pages of a hidden Sales section', () => {
    expect(
      shape(read({ nav: [{ key: 'clients' }, { key: 'sales', hidden: true }] }).spaces),
    ).toEqual({
      prospect: ['clients', 'find', 'inbox', 'agenda'],
      sell: [],
    });
  });
  it('never removes Clients', () => {
    expect(shape(read({ nav: [{ key: 'clients', hidden: true }] }).spaces).prospect).toContain(
      'clients',
    );
  });
  it('gives the person back what they had put back for themselves', () => {
    const team = fromOldMenu({ nav: [{ key: 'find', hidden: true }] }, PAGES, start)!;
    const shown = menuOf(PAGES, { team }).spaces;
    const mine = fromOldMenu({ nav: [{ key: 'clients' }, { key: 'find' }] }, PAGES, start, shown)!;
    expect(shape(shown).prospect).not.toContain('find');
    expect(shape(menuOf(PAGES, { team, mine }, LINA).spaces).prospect).toContain('find');
  });
});
