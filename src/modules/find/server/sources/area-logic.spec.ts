import { describe, expect, it } from 'vitest';

import {
  areaFromNominatim,
  areaSpanDegrees,
  bboxIntersects,
  departementFromIso,
  distanceMeters,
  inArea,
} from './area-logic.js';

describe('departementFromIso', () => {
  it('lit le département des codes Nominatim de niveau 6', () => {
    expect(departementFromIso('FR-69')).toBe('69');
    expect(departementFromIso('FR-69M')).toBe('69');
    expect(departementFromIso('FR-75C')).toBe('75');
    expect(departementFromIso('FR-2A')).toBe('2A');
    expect(departementFromIso('FR-974')).toBe('974');
    expect(departementFromIso('DE-BE')).toBeNull();
    expect(departementFromIso(undefined)).toBeNull();
  });
});

describe('areaFromNominatim', () => {
  it('ville française : boîte [ouest, sud, est, nord] et département', () => {
    const area = areaFromNominatim('Lyon', {
      display_name: 'Lyon, Métropole de Lyon, Rhône, France',
      addresstype: 'city',
      boundingbox: ['45.7073666', '45.8082628', '4.7718132', '4.8984161'],
      address: { 'ISO3166-2-lvl6': 'FR-69M', 'ISO3166-2-lvl4': 'FR-ARA', country_code: 'fr' },
    });
    expect(area).toEqual({
      query: 'Lyon',
      label: 'Lyon, Métropole de Lyon, Rhône, France',
      bbox: [4.7718132, 45.7073666, 4.8984161, 45.8082628],
      countryCode: 'FR',
      departements: ['69'],
      kind: 'city',
    });
  });

  it('région française : tous ses départements', () => {
    const area = areaFromNominatim('Île-de-France', {
      boundingbox: ['48.12', '49.24', '1.44', '3.55'],
      address: { 'ISO3166-2-lvl4': 'FR-IDF', country_code: 'fr' },
    });
    expect(area?.departements).toEqual(['75', '77', '78', '91', '92', '93', '94', '95']);
  });

  it('hors de France : pas de département', () => {
    const area = areaFromNominatim('Berlin', {
      boundingbox: ['52.33', '52.67', '13.08', '13.76'],
      address: { 'ISO3166-2-lvl4': 'DE-BE', country_code: 'de' },
    });
    expect(area?.countryCode).toBe('DE');
    expect(area?.departements).toEqual([]);
  });

  it('réponse sans boîte englobante : null', () => {
    expect(areaFromNominatim('x', { boundingbox: ['a'] })).toBeNull();
  });
});

describe('géométrie', () => {
  const area = { bbox: [4.7, 45.7, 4.9, 45.8] as [number, number, number, number] };

  it('côté le plus long', () => {
    expect(areaSpanDegrees(area)).toBeCloseTo(0.2);
  });

  it('point dans la zone, avec marge, et point inconnu accepté', () => {
    expect(inArea(area, 45.75, 4.8)).toBe(true);
    expect(inArea(area, 45.805, 4.8)).toBe(true);
    expect(inArea(area, 45.805, 4.8, 0)).toBe(false);
    expect(inArea(area, null, null)).toBe(true);
  });

  it('distance en mètres', () => {
    const meters = distanceMeters(
      { latitude: 48.8566, longitude: 2.3522 },
      { latitude: 45.764, longitude: 4.8357 },
    );
    expect(meters).toBeGreaterThan(390_000);
    expect(meters).toBeLessThan(395_000);
  });

  it('recouvrement de deux boîtes', () => {
    expect(bboxIntersects([0, 0, 2, 2], [1, 1, 3, 3])).toBe(true);
    expect(bboxIntersects([0, 0, 1, 1], [2, 2, 3, 3])).toBe(false);
  });
});
