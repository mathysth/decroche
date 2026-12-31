import { expect, it } from 'vitest';

import { foldersOf, iconOf, matcher, search } from './documents.js';

const files = [
  { id: 1, name: 'Flyer été.pdf', clientId: null },
  { id: 2, name: 'Offre.pdf', clientId: 7 },
  { id: 3, name: 'Plan.png', clientId: 7 },
  { id: 4, name: 'Offre.pdf', clientId: 8 },
];
const names = new Map([
  [7, 'Péniche Alma'],
  [8, 'Café du Port'],
]);
const folders = foldersOf(files, names);

it('range les fichiers par client, dans l’ordre alphabétique', () => {
  expect(folders).toEqual([
    { id: 8, name: 'Café du Port', count: 1 },
    { id: 7, name: 'Péniche Alma', count: 2 },
  ]);
});

it('cherche sans accent, dans le nom du fichier et celui du client', () => {
  expect(matcher('ete flyer')('Flyer été.pdf')).toBe(true);
  const clients = [
    { id: 7, name: 'Péniche Alma' },
    { id: 9, name: 'Péniche Nova' },
  ];
  const found = search('peniche', { files, folders, names, clients });
  expect(found.files.map(({ id }) => id)).toEqual([2, 3]);
  // Un client sans fichier a aussi son dossier : c'est là qu'on dépose le premier
  expect(found.folders).toEqual([
    { id: 7, name: 'Péniche Alma', count: 2 },
    { id: 9, name: 'Péniche Nova', count: 0 },
  ]);
  expect(search('alma offre', { files, folders, names, clients: [] }).files).toEqual([files[1]]);
});

it('choisit une icône d’après l’extension', () => {
  expect(['a.JPG', 'a.xlsx', 'a.pdf', 'a'].map(iconOf)).toEqual(['image', 'table', 'file', 'file']);
});
