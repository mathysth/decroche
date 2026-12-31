import { describe, expect, it } from 'vitest';

import { cleanAmenities, isSmoking, RECORD_AMENITY_GROUPS } from './amenities.js';

describe('équipements d’un lieu dans la fiche', () => {
  it('range les équipements par famille, le bar en tête de la restauration', () => {
    expect(RECORD_AMENITY_GROUPS.map((group) => group.label)).toEqual([
      'Caractéristiques',
      'Équipements',
      'Restauration',
    ]);
    expect(RECORD_AMENITY_GROUPS[2]!.items[0]).toEqual({ id: 'bar', label: 'Bar' });
  });

  it('nettoie la liste', () => {
    expect(cleanAmenities(['bar', 'wifi', 'wifi', 'jacuzzi', null])).toEqual(['wifi', 'bar']);
    expect(cleanAmenities(undefined)).toEqual([]);
  });

  it('ne connaît que ses règles sur le tabac', () => {
    expect(isSmoking('outdoor_area')).toBe(true);
    expect(isSmoking('unknown')).toBe(false);
    expect(isSmoking(null)).toBe(false);
  });
});
