import { describe, expect, it } from 'vitest';

import '../../../testing/trade.js';
import { cleanSections, sectionFacts, sectionRules, sectionShapes } from './sections.js';

const base = {
  amenities: [] as string[],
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
const clean = (activity: string, output: unknown = base) =>
  cleanSections(activity, output, {
    keepPhotos: (urls, max) =>
      urls.filter((url) => url.startsWith('https://bleu.fr/')).slice(0, max),
  });

describe('les parties de la fiche qu’un type demande', () => {
  it('nettoie les salles, les tarifs et les horaires sans rien inventer', () => {
    expect(clean('venue')).toEqual({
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
    const { amenities, smoking } = clean('venue', {
      ...base,
      amenities: ['outside-catering-allowed', 'wifi', 'bar', 'wifi'],
      smoking: 'outdoor_area',
    });
    expect(amenities).toEqual(['wifi', 'bar', 'outside-catering-allowed']);
    expect(smoking).toBe('outdoor_area');
  });

  it('laisse de côté ce que le type ne demande pas', () => {
    expect(clean('studio')).not.toHaveProperty('amenities');
    expect(clean('my-garage')).toEqual({});
  });

  it('demande à l’IA l’ensemble des parties, et dit à qui elles vont', () => {
    expect(Object.keys(sectionShapes()).sort()).toEqual([
      'amenities',
      'openingHours',
      'rooms',
      'smoking',
    ]);
    expect(sectionRules()).toContain('ne valent que pour : venue.');
  });

  it('ne dit rien d’un client dont le type ne demande rien', () => {
    expect(sectionFacts({ activity: 'my-garage' } as never)).toEqual({});
  });
});
