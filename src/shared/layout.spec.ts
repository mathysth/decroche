import { describe, expect, it } from 'vitest';

import { arrange, insertAfter, keepAbsent } from './layout.js';

const items = ['clients', 'assistant', 'find', 'sales', 'settings'].map((key) => ({
  key,
  label: key,
}));
const keys = (list: { key: string }[]) => list.map(({ key }) => key);

describe('insertAfter', () => {
  it('pose un élément après celui qu’il nomme, sinon à la fin', () => {
    const base = [{ key: 'a' }, { key: 'b' }];
    expect(keys(insertAfter(base, [{ key: 'x', after: 'a' }, { key: 'y' }]))).toEqual([
      'a',
      'x',
      'b',
      'y',
    ]);
  });
});

describe('arrange', () => {
  it('garde l’ordre de départ sans choix', () => {
    expect(keys(arrange(items))).toEqual(keys(items));
  });

  it('suit l’ordre, les noms et ce qui est caché', () => {
    const list = arrange(
      items,
      [
        { key: 'sales', label: 'Argent' },
        { key: 'clients' },
        { key: 'find', hidden: true },
        { key: 'assistant' },
        { key: 'settings' },
      ],
      'nav',
    );
    expect(keys(list)).toEqual(['sales', 'clients', 'find', 'assistant', 'settings']);
    expect(list[0]).toMatchObject({ label: 'Argent', renamed: true, hidden: false });
    expect(list[2]?.hidden).toBe(true);
  });

  it('place un nouvel élément après son voisin de départ', () => {
    const list = arrange(items, [
      { key: 'settings' },
      { key: 'sales' },
      { key: 'clients' },
      { key: 'find' },
    ]);
    expect(keys(list)).toEqual(['settings', 'sales', 'clients', 'assistant', 'find']);
  });

  it('part de la disposition de l’équipe : ce que la personne n’a pas touché en vient', () => {
    const team = arrange(
      items,
      [
        { key: 'sales', label: 'Argent' },
        { key: 'clients' },
        { key: 'assistant', hidden: true },
        { key: 'find', hidden: true },
        { key: 'settings' },
      ],
      'nav',
    );
    const mine = arrange(team, [{ key: 'clients' }, { key: 'find' }, { key: 'sales' }], 'nav');
    expect(keys(mine)).toEqual(['clients', 'assistant', 'find', 'sales', 'settings']);
    expect(mine.filter(({ hidden }) => hidden).map(({ key }) => key)).toEqual(['assistant']);
    expect(mine[3]).toMatchObject({ label: 'Argent', renamed: false });
  });

  it('ne cache jamais les réglages ni les clients', () => {
    const list = arrange(items, [{ key: 'settings', hidden: true }], 'nav');
    expect(list.every(({ hidden }) => !hidden)).toBe(true);
  });
});

describe('keepAbsent', () => {
  it('garde la place d’un module éteint', () => {
    const before = [{ key: 'clients' }, { key: 'assistant', label: 'IA' }, { key: 'find' }];
    expect(keepAbsent([{ key: 'find' }, { key: 'clients' }], before)).toEqual([
      { key: 'find' },
      { key: 'clients' },
      { key: 'assistant', label: 'IA' },
    ]);
  });
});
