/**
 * Geocoding of a search area with Nominatim (OpenStreetMap), following its usage policy: 1 request per second at most,
 * a User-Agent that identifies the tool (with no personal data), results kept 90 days in the database.
 * https://operations.osmfoundation.org/policies/nominatim/
 */
import { fetchJson, throttled } from '../../../../sdk/server.js';
import type { ResolvedArea } from '../../shared/types.js';
import { areaFromNominatim, type NominatimPlace } from './area-logic.js';
import { cachedGeocode, saveGeocode } from './store.js';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

export class AreaError extends Error {}

/** Area (city, department, region, country…) → bounding box and departments; throws AreaError if not found */
export async function resolveArea(
  rawQuery: string,
  countries: readonly string[],
): Promise<ResolvedArea> {
  const query = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!query) throw new AreaError('Zone vide : précise une ville, un département ou une région.');
  const codes = countries
    .map((code) => code.trim().toLowerCase())
    .filter((code) => /^[a-z]{2}$/.test(code));
  const cacheKey = `${query.toLowerCase()}|${codes.join(',')}`;
  const cached = cachedGeocode(cacheKey);
  if (cached !== undefined) {
    if (!cached) throw new AreaError(`Zone introuvable sur OpenStreetMap : « ${query} ».`);
    return cached;
  }
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '1',
    'accept-language': 'fr',
  });
  if (codes.length) params.set('countrycodes', codes.join(','));
  const places = await throttled('nominatim', 1_100, () =>
    fetchJson<NominatimPlace[]>(`${NOMINATIM_URL}?${params.toString()}`, { timeoutMs: 15_000 }),
  );
  const area = places[0] ? areaFromNominatim(query, places[0]) : null;
  saveGeocode(cacheKey, area);
  if (!area) throw new AreaError(`Zone introuvable sur OpenStreetMap : « ${query} ».`);
  return area;
}

/** Area suggestion while typing */
export interface PlaceSuggestion {
  label: string;
  kind: string;
}

const suggestionCache = new Map<string, { at: number; items: PlaceSuggestion[] }>();

/**
 * Suggestions of cities, departments, regions or countries while typing the area. Nominatim forbids autocomplete: we
 * use Photon (komoot, OpenStreetMap data, designed for this), throttled and cached. The chosen label is then geocoded
 * by resolveArea like free input.
 */
export async function suggestPlaces(query: string): Promise<PlaceSuggestion[]> {
  const q = query.trim().replace(/\s+/g, ' ');
  if (q.length < 2) return [];
  const key = q.toLowerCase();
  const cached = suggestionCache.get(key);
  if (cached && Date.now() - cached.at < 24 * 3600 * 1000) return cached.items;
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', q);
  url.searchParams.set('limit', '8');
  url.searchParams.set('lang', 'fr');
  for (const tag of [
    'place:city',
    'place:town',
    'place:village',
    'place:suburb',
    'boundary:administrative',
    'place:state',
    'place:country',
    'place:county',
  ])
    url.searchParams.append('osm_tag', tag);
  const data = await throttled('photon', 300, () =>
    fetchJson<{ features?: { properties?: Record<string, string | undefined> }[] }>(
      url.toString(),
      {
        timeoutMs: 8_000,
      },
    ),
  );
  const seen = new Set<string>();
  const items: PlaceSuggestion[] = [];
  for (const feature of data.features ?? []) {
    const p = feature.properties ?? {};
    if (!p.name) continue;
    const parts = [
      p.name,
      p.county !== p.name ? p.county : undefined,
      p.state !== p.name ? p.state : undefined,
      p.country !== p.name ? p.country : undefined,
    ].filter((part): part is string => Boolean(part));
    const label = [...new Set(parts)].join(', ');
    if (seen.has(label)) continue;
    seen.add(label);
    items.push({ label, kind: p.type ?? p.osm_value ?? 'lieu' });
  }
  suggestionCache.set(key, { at: Date.now(), items });
  return items;
}
