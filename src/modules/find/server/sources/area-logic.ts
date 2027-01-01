/**
 * Area of a search: reading a Nominatim response, French departments covered (for Sirene), bounding box and distances.
 * Pure functions, tested in area-logic.spec.ts.
 */
import type { ResolvedArea } from '../../shared/types.js';

/** Departments of each region (Nominatim ISO 3166-2 codes, level 4), for a regional area */
export const REGION_DEPARTEMENTS: Readonly<Record<string, readonly string[]>> = {
  'FR-ARA': ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'],
  'FR-BFC': ['21', '25', '39', '58', '70', '71', '89', '90'],
  'FR-BRE': ['22', '29', '35', '56'],
  'FR-CVL': ['18', '28', '36', '37', '41', '45'],
  'FR-COR': ['2A', '2B'],
  'FR-20R': ['2A', '2B'],
  'FR-GES': ['08', '10', '51', '52', '54', '55', '57', '67', '68', '88'],
  'FR-HDF': ['02', '59', '60', '62', '80'],
  'FR-IDF': ['75', '77', '78', '91', '92', '93', '94', '95'],
  'FR-NOR': ['14', '27', '50', '61', '76'],
  'FR-NAQ': ['16', '17', '19', '23', '24', '33', '40', '47', '64', '79', '86', '87'],
  'FR-OCC': ['09', '11', '12', '30', '31', '32', '34', '46', '48', '65', '66', '81', '82'],
  'FR-PDL': ['44', '49', '53', '72', '85'],
  'FR-PAC': ['04', '05', '06', '13', '83', '84'],
  'FR-GP': ['971'],
  'FR-MQ': ['972'],
  'FR-GF': ['973'],
  'FR-RE': ['974'],
  'FR-YT': ['976'],
};

/** Department from a level 6 ISO 3166-2 code (“FR-69”, “FR-69M” for the Lyon Metropolis, “FR-75C”) */
export function departementFromIso(code: string | null | undefined): string | null {
  const match = /^FR-(2[AB]|97[1-6]|\d{2})/i.exec((code ?? '').trim());
  return match ? match[1]!.toUpperCase() : null;
}

export interface NominatimPlace {
  display_name?: string;
  name?: string;
  addresstype?: string;
  type?: string;
  /** [south, north, west, east] as strings */
  boundingbox?: string[];
  address?: Record<string, string>;
}

/** Nominatim response → area; null if the response is unusable */
export function areaFromNominatim(query: string, place: NominatimPlace): ResolvedArea | null {
  const box = (place.boundingbox ?? []).map(Number);
  if (box.length !== 4 || box.some((value) => !Number.isFinite(value))) return null;
  const [south, north, west, east] = box as [number, number, number, number];
  const address = place.address ?? {};
  const countryCode = (address.country_code ?? '').toUpperCase() || null;
  let departements: string[] = [];
  if (countryCode === 'FR') {
    const departement = departementFromIso(address['ISO3166-2-lvl6']);
    if (departement) departements = [departement];
    else {
      const region = (address['ISO3166-2-lvl4'] ?? '').toUpperCase();
      departements = [...(REGION_DEPARTEMENTS[region] ?? [])];
    }
  }
  return {
    query,
    label: place.display_name ?? place.name ?? query,
    bbox: [west, south, east, north],
    countryCode,
    departements,
    kind: place.addresstype ?? place.type ?? 'zone',
  };
}

/** Longest side of the area, in degrees */
export function areaSpanDegrees(area: Pick<ResolvedArea, 'bbox'>): number {
  const [west, south, east, north] = area.bbox;
  return Math.max(east - west, north - south);
}

/** Point in the area, with a margin (in degrees, ≈ 1 km for 0.01) */
export function inArea(
  area: Pick<ResolvedArea, 'bbox'>,
  latitude: number | null,
  longitude: number | null,
  margin = 0.01,
): boolean {
  if (latitude === null || longitude === null) return true;
  const [west, south, east, north] = area.bbox;
  return (
    longitude >= west - margin &&
    longitude <= east + margin &&
    latitude >= south - margin &&
    latitude <= north + margin
  );
}

/** Distance in meters between two points (haversine formula) */
export function distanceMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Two [west, south, east, north] boxes overlap */
export function bboxIntersects(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}
