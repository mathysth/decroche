import { describe, expect, it } from 'vitest';

import { amenityGroups, cleanAmenities, isSmoking } from './amenities.js';

describe('amenities of a place in the record', () => {
  it('groups amenities by family, with the bar first in catering', () => {
    expect(amenityGroups().map((group) => group.label)).toEqual([
      'Features',
      'Amenities',
      'Catering',
    ]);
    expect(amenityGroups()[2]!.items[0]).toEqual({ id: 'bar', label: 'Bar' });
  });

  it('cleans up the list', () => {
    expect(cleanAmenities(['bar', 'wifi', 'wifi', 'jacuzzi', null])).toEqual(['wifi', 'bar']);
    expect(cleanAmenities(undefined)).toEqual([]);
  });

  it('only knows its own smoking rules', () => {
    expect(isSmoking('outdoor_area')).toBe(true);
    expect(isSmoking('unknown')).toBe(false);
    expect(isSmoking(null)).toBe(false);
  });
});
