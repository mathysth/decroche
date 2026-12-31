import { expect, it } from 'vitest';

import { asKind } from './store.js';

it('donne au noyau un type de client, et où le chercher', () => {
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
  // Son nom sert d'expression régulière : rien d'autre que des lettres et des espaces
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
