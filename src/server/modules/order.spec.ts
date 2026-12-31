import { describe, expect, it } from 'vitest';

import { dependentsOf, neededBy, orderModules } from './order.js';

const module = (id: string, ...requires: string[]) => ({ manifest: { id, requires } });
const ids = (modules: { manifest: { id: string } }[]) => modules.map(({ manifest }) => manifest.id);

describe('orderModules', () => {
  it('met chaque module après ceux dont il a besoin', () => {
    const { ordered, rejected } = orderModules([
      module('offers', 'pages'),
      module('pages', 'places'),
      module('places'),
    ]);
    expect(ids(ordered)).toEqual(['places', 'pages', 'offers']);
    expect(rejected).toEqual([]);
  });

  it('écarte un module sans son appui, et ceux qui comptaient sur lui', () => {
    const { ordered, rejected } = orderModules([
      module('pages', 'absent'),
      module('offers', 'pages'),
      module('places'),
    ]);
    expect(ids(ordered)).toEqual(['places']);
    expect(rejected.map(({ id }) => id).sort()).toEqual(['offers', 'pages']);
  });

  it('écarte une boucle et un identifiant invalide sans arrêter les autres', () => {
    const { ordered, rejected } = orderModules([
      module('one', 'two'),
      module('two', 'one'),
      module('../evil'),
      module('admin'),
      module('places'),
    ]);
    expect(ids(ordered)).toEqual(['places']);
    expect(rejected.map(({ id }) => id).sort()).toEqual(['../evil', 'admin', 'one', 'two']);
  });
});

describe('dépendances', () => {
  const modules = [module('places'), module('pages', 'places'), module('offers', 'pages')];

  it('donne tout ce qu’il faut allumer, le plus nécessaire d’abord', () => {
    expect(neededBy('offers', modules)).toEqual(['places', 'pages']);
    expect(neededBy('places', modules)).toEqual([]);
  });

  it('donne ceux qui s’arrêteraient sans lui', () => {
    expect(dependentsOf('places', modules)).toEqual(['offers', 'pages']);
    expect(dependentsOf('offers', modules)).toEqual([]);
  });
});
