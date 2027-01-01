import { describe, expect, it } from 'vitest';

import { createSearch } from './search.js';

const places = [
  { name: 'Le Pin Loft', city: 'Paris' },
  {
    name: 'Le-Loft',
    city: 'Dijon',
    details: ['https://le-loft.example/'],
    phones: ['+33353010883'],
  },
  { name: 'La Graine de Cœur', city: 'Rennes' },
  { name: 'Espace M', city: 'Lille', details: ['https://www.leloftdesquais.example/'] },
  { name: 'Domaine de la Maynière', city: 'Tours' },
  { name: "Bar chez l'Ernest", city: 'Saint-Nazaire' },
];
const search = createSearch(places, (place) => place);
const names = (query: string) => search(query).map((place) => place.name);

describe('createSearch', () => {
  it('ne tient pas compte des tirets, espaces et majuscules', () => {
    for (const query of ['le loft', 'LE-LOFT', 'leloft', 'Le  Loft ', 'loft le'])
      expect(names(query)).toContain('Le-Loft');
    expect(names('le loft')[0]).toBe('Le-Loft');
    expect(names('le loft')).toContain('Espace M');
  });

  it('ne tient pas compte des accents ni des apostrophes', () => {
    expect(names('graine de coeur')).toEqual(['La Graine de Cœur']);
    expect(names('chez ernest')).toEqual(["Bar chez l'Ernest"]);
  });

  it('accepte une faute de frappe et croise le nom et la ville', () => {
    expect(names('meiniere')).toEqual(['Domaine de la Maynière']);
    expect(names('grainne')).toEqual(['La Graine de Cœur']);
    expect(names('loft dijon')).toEqual(['Le-Loft']);
  });

  it('trouve un numéro quelle que soit son écriture', () => {
    for (const query of ['03 53 01', '+33 3 53 01 08 83', '0353010883'])
      expect(names(query)).toEqual(['Le-Loft']);
  });

  it('ne renvoie rien sans mot', () => {
    expect(search(' - ')).toEqual([]);
  });
});
