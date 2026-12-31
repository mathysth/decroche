/**
 * Géocodage de la zone d'une recherche avec Nominatim (OpenStreetMap), selon sa politique d'usage : 1 requête par
 * seconde au plus, User-Agent qui identifie l'outil (sans donnée personnelle), résultats gardés 90 jours en base.
 * https://operations.osmfoundation.org/policies/nominatim/
 */
import { fetchJson, throttled } from '../../../../sdk/server.js';
import type { ResolvedArea } from '../../shared/types.js';
import { areaFromNominatim, type NominatimPlace } from './area-logic.js';
import { cachedGeocode, saveGeocode } from './store.js';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

export class AreaError extends Error {}

/** Zone (ville, département, région, pays…) → boîte englobante et départements ; lève AreaError si introuvable */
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

/** Suggestion de zone pendant la saisie */
export interface PlaceSuggestion {
  label: string;
  kind: string;
}

const suggestionCache = new Map<string, { at: number; items: PlaceSuggestion[] }>();

/**
 * Suggestions de villes, départements, régions ou pays pendant la saisie de la zone. Nominatim interdit
 * l'autocomplétion : on passe par Photon (komoot, données OpenStreetMap, conçu pour ça), espacé et mis en cache.
 * Le libellé choisi est ensuite géocodé par resolveArea comme une saisie libre.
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
