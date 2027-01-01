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
  it('range par sujet, dans l’ordre du menu', () => {
    expect(shape(defaultSpaces(PAGES))).toEqual({
      prospect: ['clients', 'find', 'inbox', 'agenda'],
      sell: ['sales.deals', 'sales.contracts', 'sales.expenses', 'sales.calls'],
    });
  });
  it('ne fait qu’un espace quand il y a peu de modules', () => {
    expect(shape(defaultSpaces(CORE))).toEqual({ prospect: ['clients', 'agenda', 'sales.deals'] });
  });
  it('ouvre un espace dès qu’il a de quoi le remplir, sans le vider ailleurs', () => {
    const spaces = shape(defaultSpaces([...PAGES, ...FOLLOW]));
    expect(spaces.follow).toEqual(['clients', 'inbox', 'agenda', 'support', 'reviews']);
    expect(spaces.prospect).toEqual(['clients', 'find', 'agenda']);
  });
  it('laisse de côté une page sans sujet', () => {
    expect(Object.values(shape(defaultSpaces([...CORE, page('map')]))).flat()).not.toContain('map');
  });
  it('garde les espaces d’un menu déjà rangé', () => {
    const spaces = shape(defaultSpaces([...PAGES, ...FOLLOW], ['prospect', 'sell']));
    expect(Object.keys(spaces)).toEqual(['prospect', 'sell']);
    expect(spaces.prospect).toContain('support');
  });
});

describe('applyChoices et choicesOf', () => {
  const base: Space[] = [
    { id: 'prospect', keys: ['clients', 'find', 'agenda'] },
    { id: 'sell', keys: ['sales.deals', 'sales.contracts'] },
  ];
  it('ne retient rien tant que rien n’a changé', () => {
    expect(choicesOf(base, base)).toEqual([]);
    expect(applyChoices(base)).toEqual(base);
  });
  it('retrouve ce qui a été rangé : ordre, noms, ajouts, retraits, espaces créés et supprimés', () => {
    const next: Space[] = [
      { id: 'own-abcdef', label: 'Terrain', icon: 'route', home: 'agenda', keys: ['agenda'] },
      { id: 'prospect', label: 'Dehors', keys: ['agenda', 'clients', 'sales.deals'] },
    ];
    expect(applyChoices(base, choicesOf(base, next))).toEqual(next);
  });
  it('laisse une page qui arrive prendre sa place, après le même voisin', () => {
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
  it('pose les choix de chacun sur ceux de l’équipe', () => {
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
  it('ne montre un espace réservé qu’à ceux qu’il nomme', () => {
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
  it('rend sa place, ou son retrait, à un module rallumé', () => {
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
  it('garde un espace où l’on a mis quelque chose, même quand ses modules sont éteints', () => {
    const team = arranged(PAGES, (spaces) =>
      spaces.map((space) =>
        space.id === 'sell' ? { ...space, keys: [...space.keys, 'find'] } : space,
      ),
    );
    const { spaces } = menuOf([...CORE, page('find', 'prospect')], { team });
    expect(shape(spaces).sell).toEqual(['sales.deals', 'find']);
  });
});

describe('où on est', () => {
  const spaces = [
    { id: 'prospect', keys: ['clients', 'agenda'] },
    { id: 'own-abcdef', keys: ['agenda', 'sales.contracts'] },
  ];
  it('reste dans l’espace ouvert s’il a la page, sinon va au premier qui l’a', () => {
    expect(spaceWith(spaces, 'agenda', 'own-abcdef')?.id).toBe('own-abcdef');
    expect(spaceWith(spaces, 'clients', 'own-abcdef')?.id).toBe('prospect');
    expect(spaceWith(spaces, 'agenda')?.id).toBe('prospect');
    expect(spaceWith(spaces, 'find', 'prospect')).toBeNull();
  });
  it('lit la page dans l’adresse', () => {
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

  it('ne fait rien sans menu d’avant', () => {
    expect(fromOldMenu({}, PAGES, start)).toBeNull();
  });
  it('garde l’ordre, les noms et ce qui était caché', () => {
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
        { key: 'deals', label: 'Devis' },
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
      { key: 'sales.deals', label: 'Devis' },
      { key: 'inbox', label: 'Courrier' },
    ]);
  });
  it('enlève toutes les pages d’une section Ventes cachée', () => {
    expect(
      shape(read({ nav: [{ key: 'clients' }, { key: 'sales', hidden: true }] }).spaces),
    ).toEqual({
      prospect: ['clients', 'find', 'inbox', 'agenda'],
      sell: [],
    });
  });
  it('n’enlève jamais Clients', () => {
    expect(shape(read({ nav: [{ key: 'clients', hidden: true }] }).spaces).prospect).toContain(
      'clients',
    );
  });
  it('rend à la personne ce qu’elle avait remis chez elle', () => {
    const team = fromOldMenu({ nav: [{ key: 'find', hidden: true }] }, PAGES, start)!;
    const shown = menuOf(PAGES, { team }).spaces;
    const mine = fromOldMenu({ nav: [{ key: 'clients' }, { key: 'find' }] }, PAGES, start, shown)!;
    expect(shape(shown).prospect).not.toContain('find');
    expect(shape(menuOf(PAGES, { team, mine }, LINA).spaces).prospect).toContain('find');
  });
});
