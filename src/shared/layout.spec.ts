import { describe, expect, it } from 'vitest';

import { arrange, insertAfter, keepAbsent } from './layout.js';

const items = ['info', 'notes', 'record', 'sales', 'files'].map((key) => ({ key, label: key }));
const keys = (list: { key: string }[]) => list.map(({ key }) => key);

describe('insertAfter', () => {
  it('places an item after the one it names, otherwise at the end', () => {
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
  it('keeps the starting order when nothing was chosen', () => {
    expect(keys(arrange(items))).toEqual(keys(items));
  });

  it('follows the order, the names and what is hidden', () => {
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

  it('places a new item after its original neighbour', () => {
    const list = arrange(items, [
      { key: 'files' },
      { key: 'sales' },
      { key: 'info' },
      { key: 'record' },
    ]);
    expect(keys(list)).toEqual(['files', 'sales', 'info', 'notes', 'record']);
  });

  it('starts from the team’s layout: what the person didn’t touch comes from it', () => {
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

  it('never hides a client’s information', () => {
    const list = arrange(items, [{ key: 'info', hidden: true }], 'lead-tabs');
    expect(list.every(({ hidden }) => !hidden)).toBe(true);
  });
});

describe('keepAbsent', () => {
  it('keeps the place of a module that is off', () => {
    const before = [{ key: 'clients' }, { key: 'assistant', label: 'AI' }, { key: 'find' }];
    expect(keepAbsent([{ key: 'find' }, { key: 'clients' }], before)).toEqual([
      { key: 'find' },
      { key: 'clients' },
      { key: 'assistant', label: 'AI' },
    ]);
  });
});
