import { describe, expect, it } from 'vitest';

import { arrange, insertAfter, keepAbsent } from './layout.js';

const items = ['info', 'notes', 'record', 'sales', 'files'].map((key) => ({ key, label: key }));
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
        { key: 'info' },
        { key: 'record', hidden: true },
        { key: 'notes' },
        { key: 'files' },
      ],
      'lead-tabs',
    );
    expect(keys(list)).toEqual(['sales', 'info', 'record', 'notes', 'files']);
    expect(list[0]).toMatchObject({ label: 'Argent', renamed: true, hidden: false });
    expect(list[2]?.hidden).toBe(true);
  });

  it('place un nouvel élément après son voisin de départ', () => {
    const list = arrange(items, [
      { key: 'files' },
      { key: 'sales' },
      { key: 'info' },
      { key: 'record' },
    ]);
    expect(keys(list)).toEqual(['files', 'sales', 'info', 'notes', 'record']);
  });

  it('part de la disposition de l’équipe : ce que la personne n’a pas touché en vient', () => {
    const team = arrange(
      items,
      [
        { key: 'sales', label: 'Argent' },
        { key: 'info' },
        { key: 'notes', hidden: true },
        { key: 'record', hidden: true },
        { key: 'files' },
      ],
      'lead-tabs',
    );
    const mine = arrange(team, [{ key: 'info' }, { key: 'record' }, { key: 'sales' }], 'lead-tabs');
    expect(keys(mine)).toEqual(['info', 'notes', 'record', 'files', 'sales']);
    expect(mine.filter(({ hidden }) => hidden).map(({ key }) => key)).toEqual(['notes']);
    expect(mine[4]).toMatchObject({ label: 'Argent', renamed: false });
  });

  it('ne cache jamais les informations d’un client', () => {
    const list = arrange(items, [{ key: 'info', hidden: true }], 'lead-tabs');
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
