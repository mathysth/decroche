/**
 * OpenStreetMap through the Overpass API (free, no key, worldwide). Tags checked on the OSM wiki and taginfo:
 * amenity=studio + studio=audio (documented; studio=music, recording, musical_instrument_practice less common),
 * amenity=music_venue (“in use”), amenity=events_venue (de facto), amenity=conference_centre, amenity=nightclub,
 * amenity=arts_centre. Data © OpenStreetMap contributors, ODbL 1.0 license.
 * https://wiki.openstreetmap.org/wiki/Overpass_API  https://wiki.openstreetmap.org/wiki/Key:studio
 */
import { fetchJson, HttpError, normalizeSiret, throttled } from '../../../../sdk/server.js';
import { inArea } from './area-logic.js';
import { kindMatching, termsFor } from './config.js';
import { accentPattern, allWords, kindNamed, stemsOf, wordParams, wordsWithout } from './names.js';
import { OK, roundedBox, type SourceDefinition } from './registry.js';
import {
  SourceSkipped,
  type EntityKind,
  type SourceQuery,
  type SourceRecord,
  type SourceResult,
} from './types.js';

export const OSM_LICENSE = 'ODbL 1.0, © contributeurs OpenStreetMap';

/** Public instances, tried in order (the main one sometimes answers 502/504 when loaded) */
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** “key=value” or “key~expression” → Overpass filter; studio=* implies amenity=studio */
export function selectorFilter(selector: string): string | null {
  const match = /^([a-z0-9_:]+)(=|~)(.+)$/i.exec(selector.trim());
  if (!match) return null;
  const [, key, op, value] = match as unknown as [string, string, string, string];
  if (/["\\[\];\n]/.test(value)) return null;
  const filter = `["${key}"${op}"${value}"]`;
  return key === 'studio' ? `["amenity"="studio"]${filter}` : filter;
}

/** A place of business, not a street or a bus stop with the same word */
const ACTIVITY = '[~"^(amenity|shop|office|craft|leisure|tourism|healthcare)$"~"."]';

/** Overpass query for a [west, south, east, north] area; pure, tested in osm.spec.ts */
export function overpassQuery(
  bbox: readonly [number, number, number, number],
  selectors: readonly string[],
  words: readonly string[] = [],
): string {
  const [west, south, east, north] = bbox.map((value) => Number(value.toFixed(6)));
  const box = `(${south},${west},${north},${east})`;
  const parts = selectors
    .map(selectorFilter)
    .filter((filter): filter is string => filter !== null)
    .map((filter) => `nwr${filter}${box};`);
  const stems = stemsOf(words);
  if (stems.length)
    parts.push(`nwr["name"~"${stems.map(accentPattern).join('|')}",i]${ACTIVITY}${box};`);
  return `[out:json][timeout:90];(${parts.join('')});out center tags;`;
}

const first = (tags: Record<string, string>, keys: string[]): string | null => {
  for (const key of keys) {
    const value = tags[key]?.split(';')[0]?.trim();
    if (value) return value;
  }
  return null;
};

/** Does the selector pick this element? Same reading as selectorFilter */
export function selects(selector: string, tags: Record<string, string>): boolean {
  const match = /^([a-z0-9_:]+)(=|~)(.+)$/i.exec(selector.trim());
  if (!match) return false;
  const [, key, op, value] = match as unknown as [string, string, string, string];
  const tag = tags[key];
  if (tag === undefined || (key === 'studio' && tags.amenity !== 'studio')) return false;
  if (op === '=') return tag === value;
  try {
    return new RegExp(value).test(tag);
  } catch {
    // Expression that Overpass understands and JavaScript does not: Overpass has already chosen
    return true;
  }
}

/** “amenity=music_venue”, and the detail of a studio */
function categoryOf(tags: Record<string, string>): string {
  if (tags.amenity === 'studio') return `amenity=studio, studio=${tags.studio ?? '?'}`;
  const key = ['amenity', 'shop', 'office', 'craft', 'leisure', 'tourism', 'healthcare'].find(
    (name) => tags[name],
  );
  return key ? `${key}=${tags[key]}` : 'amenity=?';
}

/** Overpass elements → records (no name: ignored); pure, tested in osm.spec.ts */
export function osmRecords(
  elements: readonly OverpassElement[],
  area: Parameters<typeof inArea>[0],
  kindOf: (tags: Record<string, string>) => EntityKind | null,
): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (const element of elements) {
    const tags = element.tags ?? {};
    const name = first(tags, ['name', 'brand', 'operator']);
    if (!name) continue;
    const latitude = element.lat ?? element.center?.lat ?? null;
    const longitude = element.lon ?? element.center?.lon ?? null;
    if (!inArea(area, latitude, longitude, 0)) continue;
    const street = [first(tags, ['addr:housenumber']), first(tags, ['addr:street'])]
      .filter(Boolean)
      .join(' ');
    const postcode = first(tags, ['addr:postcode', 'contact:postcode']);
    const city = first(tags, ['addr:city', 'contact:city']);
    const address = [street, [postcode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const closed =
      Object.keys(tags).some((key) => /^(disused|abandoned|was|demolished|removed):/.test(key)) ||
      /^(closed|off)$/i.test(tags.opening_hours ?? '');
    const siret = normalizeSiret(tags['ref:FR:SIRET']);
    records.push({
      source: 'osm',
      externalId: `${element.type}/${element.id}`,
      name,
      entityType: kindOf(tags),
      category: categoryOf(tags),
      website: first(tags, ['website', 'contact:website', 'url']),
      phone: first(tags, ['phone', 'contact:phone', 'contact:mobile']),
      email: first(tags, ['email', 'contact:email']),
      address: address || null,
      postcode,
      city,
      country: (tags['addr:country'] ?? '').toUpperCase() || null,
      latitude,
      longitude,
      siret: siret && siret.length === 14 ? siret : null,
      closed,
      confidence: null,
      url: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      license: OSM_LICENSE,
    });
  }
  return records;
}

async function runOverpass(query: string): Promise<OverpassElement[]> {
  let lastError: unknown = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const data = await throttled('overpass', 1_000, () =>
        fetchJson<{ elements?: OverpassElement[] }>(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }).toString(),
          timeoutMs: 100_000,
        }),
      );
      return data.elements ?? [];
    } catch (error) {
      lastError = error;
      // Instance overloaded or unavailable: try the next one; a rejected query (400) would not change
      if (error instanceof HttpError && error.status === 400) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Overpass injoignable');
}

const wordsOf = (query: SourceQuery) => wordsWithout(query.config.osm.tags, query);

async function fetchOsm(query: SourceQuery): Promise<SourceResult> {
  const { area, kinds, config } = query;
  const selectors = termsFor(config.osm.tags, kinds);
  const words = wordsOf(query);
  if (selectors.length === 0 && stemsOf(allWords(words)).length === 0)
    throw new SourceSkipped('Aucun tag OSM configuré pour ce type.');
  const elements = await runOverpass(overpassQuery(area.bbox, selectors, allWords(words)));
  const records = osmRecords(
    elements,
    area,
    (tags) =>
      kindMatching(config.osm.tags, kinds, (selector) => selects(selector, tags)) ??
      kindNamed(words, kinds, tags.name ?? ''),
  );
  return { records, detail: `${elements.length} éléments OSM` };
}

export const osmSource: SourceDefinition = {
  id: 'osm',
  name: 'OpenStreetMap',
  type: 'builtin',
  enabledByDefault: true,
  needsSmallArea: true,
  fetch: fetchOsm,
  availability: () => OK,
  rank: { name: 10, website: 10, phone: 20, email: 10, address: 20, siret: 20, location: 10 },
  cacheParams: (query) => ({
    bbox: roundedBox(query),
    kinds: query.kinds,
    osm: query.config.osm,
    ...wordParams(wordsOf(query)),
  }),
};
