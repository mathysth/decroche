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

it('garde l’ordre et les identifiants d’origine : ils sont écrits dans les bases existantes', () => {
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

it('refuse un identifiant déjà pris ou qui casserait une clé', () => {
  expect(() => registerSource(own('osm'))).toThrow(/déjà rangée/);
  expect(() => registerSource(own('own:1'))).toThrow(/refusé/);
  expect(['own-1', 'service-visits'].every(isSourceId)).toBe(true);
  expect(['', '1a', 'A', '__proto__', 'a b'].some(isSourceId)).toBe(false);
});

it('suit une liste qui change, sans laisser remplacer une source d’ici', () => {
  let list = [own('own-1'), own('sirene')];
  registerSourceProvider(() => list);
  expect(sourceName('own-1')).toBe('Source own-1');
  expect(sourceName('sirene')).toBe('Sirene');
  expect(defaultEnabled()['own-1']).toBe(true);
  expect(rankOf('own-1', 'phone')).toBeLessThan(rankOf('osm', 'phone')!);

  list = [];
  provideRemovedNames((id) => (id === 'own-1' ? 'Mon annuaire' : null));
  expect(sourceName('own-1')).toBe('Mon annuaire');
  expect(sourceName('own-2')).toBe('Source retirée');
  // Une source partie passe après toutes les autres ; une source qui ne donne pas ce champ n'en donne pas
  expect(rankOf('own-1', 'phone')).toBeGreaterThan(rankOf('osm', 'phone')!);
  expect(rankOf('claude', 'phone')).toBeNull();
});
