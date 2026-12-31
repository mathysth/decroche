import { expect, it } from 'vitest';

import { moved, placeAt } from './reorder';

it('déplace une ligne sans perdre les autres', () => {
  expect(moved(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
  expect(moved(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
  expect(moved(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'b', 'c']);
});

it('échange deux lignes une fois le milieu de la voisine dépassé', () => {
  // Trois lignes de 40, 80 et 40 px
  const middles = [20, 80, 140];
  expect(placeAt(middles, 0, 79)).toBe(0);
  expect(placeAt(middles, 0, 81)).toBe(1);
  expect(placeAt(middles, 0, 500)).toBe(2);
  expect(placeAt(middles, 2, 81)).toBe(2);
  expect(placeAt(middles, 2, 10)).toBe(0);
});
