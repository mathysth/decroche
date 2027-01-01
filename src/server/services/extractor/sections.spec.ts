import { describe, expect, it } from 'vitest';

import '../../../testing/trade.js';
import { cleanSections, sectionFacts, sectionRules, sectionShapes } from './sections.js';

const base = {
  amenities: [] as string[],
  smoking: 'unknown',
  rooms: [
    {
      name: 'Room A',
      capacity: 0,
      surfaceM2: 20,
      equipment: ['Batterie', 'Batterie', ''],
      prices: [
        { label: 'Hour', durationMin: 60, priceCents: 2500 },
        { label: 'Error', durationMin: 2, priceCents: -5 },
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

describe('the parts of the record that a type asks for', () => {
  it('cleans up rooms, prices and opening hours without making anything up', () => {
    expect(clean('venue')).toEqual({
      amenities: [],
      smoking: null,
      rooms: [
        {
          name: 'Room A',
          capacity: null,
          surfaceM2: 20,
          equipment: ['Batterie'],
          prices: [{ label: 'Hour', durationMin: 60, priceCents: 2500 }],
          photoUrls: ['https://bleu.fr/a.jpg'],
        },
      ],
      openingHours: [{ weekday: 1, startMin: 600, endMin: 1380 }],
    });
  });

  it('keeps known amenities, without duplicates, and smoking only if it is written', () => {
    const { amenities, smoking } = clean('venue', {
      ...base,
      amenities: ['outside-catering-allowed', 'wifi', 'bar', 'wifi'],
      smoking: 'outdoor_area',
    });
    expect(amenities).toEqual(['wifi', 'bar', 'outside-catering-allowed']);
    expect(smoking).toBe('outdoor_area');
  });

  it('leaves out what the type doesn’t ask for', () => {
    expect(clean('studio')).not.toHaveProperty('amenities');
    expect(clean('my-garage')).toEqual({});
  });

  it('asks the AI for all the parts, and says which types they apply to', () => {
    expect(Object.keys(sectionShapes()).sort()).toEqual([
      'amenities',
      'openingHours',
      'rooms',
      'smoking',
    ]);
    expect(sectionRules()).toContain('only apply to: venue.');
  });

  it('says nothing about a client whose type asks for nothing', () => {
    expect(sectionFacts({ activity: 'my-garage' } as never)).toEqual({});
  });
});
