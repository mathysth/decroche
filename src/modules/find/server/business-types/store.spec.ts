import { expect, it } from 'vitest';

import { asKind } from './store.js';

it('gives the core a client type, and where to look for it', () => {
  const { kind, target } = asKind({
    id: 'my-garage',
    label: 'Garage',
    plural: 'Garages',
    words: ['garage', 'carrosserie'],
    osm: ['shop=car_repair'],
    naf: ['45.20A'],
    overture: [],
    google: 'car_repair',
  });
  expect(kind).toMatchObject({ id: 'my-garage', label: 'Garage', plural: 'Garages', own: true });
  // Its name is used as a regular expression: nothing but letters and spaces
  expect(new RegExp(`^(${kind.words!.fr})$`).test('garages')).toBe(true);
  expect(target).toMatchObject({
    entityType: 'my-garage',
    osm: ['shop=car_repair'],
    naf: [{ code: '45.20A', keywords: [] }],
    words: ['garage', 'carrosserie'],
    google: 'car_repair',
    enabledByDefault: true,
  });
});
