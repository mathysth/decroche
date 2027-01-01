import { expect, it } from 'vitest';

import './builtin.js';

import {
  allSources,
  defaultEnabled,
  isSourceId,
  OK,
  OWN_RANK,
  provideRemovedNames,
  rankOf,
  registerSource,
  registerSourceProvider,
  type SourceDefinition,
  sourceInfo,
  sourceName,
} from './registry.js';

const own = (id: string): SourceDefinition => ({
  id,
  name: `Source ${id}`,
  type: 'api',
  enabledByDefault: true,
  availability: () => OK,
  rank: OWN_RANK,
});

it('keeps the original order and IDs: they are written in existing databases', () => {
  expect(allSources().map(({ id }) => id)).toEqual([
    'claude',
    'sirene',
    'osm',
    'overture',
    'foursquare',
    'google',
  ]);
  expect(
    allSources()
      .map(sourceInfo)
      .filter(({ finds }) => !finds),
  ).toMatchObject([{ id: 'google' }]);
});

it('refuses an ID already taken or one that would break a key', () => {
  expect(() => registerSource(own('osm'))).toThrow(/already registered/);
  expect(() => registerSource(own('own:1'))).toThrow(/refused/);
  expect(['own-1', 'service-visits'].every(isSourceId)).toBe(true);
  expect(['', '1a', 'A', '__proto__', 'a b'].some(isSourceId)).toBe(false);
});

it('follows a list that changes, without letting it replace a built-in source', () => {
  let list = [own('own-1'), own('sirene')];
  registerSourceProvider(() => list);
  expect(sourceName('own-1')).toBe('Source own-1');
  expect(sourceName('sirene')).toBe('Sirene');
  expect(defaultEnabled()['own-1']).toBe(true);
  expect(rankOf('own-1', 'phone')).toBeLessThan(rankOf('osm', 'phone')!);

  list = [];
  provideRemovedNames((id) => (id === 'own-1' ? 'My directory' : null));
  expect(sourceName('own-1')).toBe('My directory');
  expect(sourceName('own-2')).toBe('Removed source');
  // A departed source ranks after all the others; a source that does not give this field gives none
  expect(rankOf('own-1', 'phone')).toBeGreaterThan(rankOf('osm', 'phone')!);
  expect(rankOf('claude', 'phone')).toBeNull();
});
