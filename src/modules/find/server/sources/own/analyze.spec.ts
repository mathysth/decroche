import { expect, it } from 'vitest';

import { analyze } from './analyze.js';

it('trouve la liste et reconnaît les champs par leur nom et leur contenu', () => {
  const [list] = analyze({
    meta: { total: 2 },
    results: [
      {
        id: 7,
        displayName: { text: 'Garage Martin' },
        contact: { tel: '04 78 00 00 00', emails: ['a@martin.fr'] },
        website: 'https://martin.fr',
        lat: 45.7,
        lng: 4.8,
      },
      { id: 8, displayName: { text: 'Garage Petit' } },
    ],
  });
  expect(list).toMatchObject({
    path: ['results'],
    count: 2,
    mapping: {
      name: ['displayName', 'text'],
      phone: ['contact', 'tel'],
      email: ['contact', 'emails', '0'],
      website: ['website'],
      latitude: ['lat'],
      longitude: ['lng'],
      externalId: ['id'],
    },
  });
  expect(list!.fields.find(({ path }) => path[0] === 'website')?.values).toEqual([
    'https://martin.fr',
    null,
  ]);
});

it('lit une réponse qui est la liste, et une position en GeoJSON', () => {
  const [list] = analyze([{ nom: 'Garage', geometry: { coordinates: [4.8, 45.7] } }]);
  expect(list).toMatchObject({
    path: [],
    mapping: {
      name: ['nom'],
      longitude: ['geometry', 'coordinates', '0'],
      latitude: ['geometry', 'coordinates', '1'],
    },
  });
});

it('ne prend pas un champ qui n’en a que le nom', () => {
  const [list] = analyze([{ name: 'Garage', phone: 'non renseigné', lat: 45.7 }]);
  expect(list!.mapping.phone).toBeUndefined();
  // Une position à moitié lue ne sert à rien
  expect(list!.mapping.latitude).toBeUndefined();
});

it('met d’abord la liste qui ressemble à des clients', () => {
  const lists = analyze({
    filters: [{ key: 'a' }, { key: 'b' }, { key: 'c' }],
    data: { items: [{ name: 'Garage', city: 'Lyon' }] },
  });
  expect(lists.map(({ path }) => path)).toEqual([['data', 'items'], ['filters']]);
});

it('ne trouve rien dans une réponse vide, et ne se perd pas dans une réponse énorme', () => {
  expect(analyze({ results: [] })).toEqual([]);
  expect(analyze(null)).toEqual([]);
  const wide = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`f${i}`, 'x']));
  expect(analyze([{ name: 'A', ...wide }])[0]!.fields.length).toBeLessThanOrEqual(80);
});
