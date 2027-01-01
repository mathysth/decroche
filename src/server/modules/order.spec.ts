import { describe, expect, it } from 'vitest';

import { dependentsOf, neededBy, orderModules } from './order.js';

const module = (id: string, ...requires: string[]) => ({ manifest: { id, requires } });
const ids = (modules: { manifest: { id: string } }[]) => modules.map(({ manifest }) => manifest.id);

describe('orderModules', () => {
  it('puts each module after the ones it needs', () => {
    const { ordered, rejected } = orderModules([
      module('offers', 'pages'),
      module('pages', 'places'),
      module('places'),
    ]);
    expect(ids(ordered)).toEqual(['places', 'pages', 'offers']);
    expect(rejected).toEqual([]);
  });

  it('keeps a module without its support: that one can arrive later', () => {
    const { ordered, rejected } = orderModules([
      module('pages', 'absent'),
      module('offers', 'pages'),
      module('places'),
    ]);
    expect(ids(ordered)).toEqual(['pages', 'offers', 'places']);
    expect(rejected).toEqual([]);
  });

  it('discards a loop and an invalid ID without stopping the others', () => {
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

describe('dependencies', () => {
  const modules = [module('places'), module('pages', 'places'), module('offers', 'pages')];

  it('gives everything that has to be turned on, most needed first', () => {
    expect(neededBy('offers', modules)).toEqual(['places', 'pages']);
    expect(neededBy('places', modules)).toEqual([]);
  });

  it('gives the ones that would stop without it', () => {
    expect(dependentsOf('places', modules)).toEqual(['offers', 'pages']);
    expect(dependentsOf('offers', modules)).toEqual([]);
  });
});
