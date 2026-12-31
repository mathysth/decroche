import { describe, expect, it } from 'vitest';

import { recordExtractor, type PlaceExtraction } from './record.js';

const base: PlaceExtraction = {
  amenities: [],
  smoking: 'unknown',
  rooms: [
    {
      name: 'Salle A',
      capacity: 0,
      surfaceM2: 20,
      equipment: ['Batterie', 'Batterie', ''],
      prices: [
        { label: 'Heure', durationMin: 60, priceCents: 2500 },
        { label: 'Erreur', durationMin: 2, priceCents: -5 },
      ],
      photoUrls: ['https://bleu.fr/a.jpg', 'https://evil.fr/x.jpg'],
    },
    { name: '   ', capacity: null, surfaceM2: null, equipment: [], prices: [], photoUrls: [] },
  ],
  openingHours: [
    { weekday: 1, startMin: 600, endMin: 1380 },
    { weekday: 7, startMin: 0, endMin: 100 },
    { weekday: 2, startMin: 900, endMin: 800 },
  ],
};
const clean = (output: PlaceExtraction) =>
  recordExtractor.clean(output, {
    keepPhotos: (urls, max) =>
      urls.filter((url) => url.startsWith('https://bleu.fr/')).slice(0, max),
  });

describe('ce que l’IA a lu d’un lieu', () => {
  it('nettoie les salles, les tarifs et les horaires sans rien inventer', () => {
    expect(clean(base)).toEqual({
      amenities: [],
      smoking: null,
      rooms: [
        {
          name: 'Salle A',
          capacity: null,
          surfaceM2: 20,
          equipment: ['Batterie'],
          prices: [{ label: 'Heure', durationMin: 60, priceCents: 2500 }],
          photoUrls: ['https://bleu.fr/a.jpg'],
        },
      ],
      openingHours: [{ weekday: 1, startMin: 600, endMin: 1380 }],
    });
  });

  it('garde les équipements connus, sans doublon, et le tabac seulement s’il est écrit', () => {
    const { amenities, smoking } = clean({
      ...base,
      amenities: ['outside-catering-allowed', 'wifi', 'bar', 'wifi'],
      smoking: 'outdoor_area',
    });
    expect(amenities).toEqual(['wifi', 'bar', 'outside-catering-allowed']);
    expect(smoking).toBe('outdoor_area');
  });
});
