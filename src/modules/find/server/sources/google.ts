/**
 * Google Places API (New), only within its free quota, to ENRICH a candidate (phone, site, open or closed) before its
 * verification. Disabled without GOOGLE_PLACES_API_KEY.
 *
 * Billing (checked on developers.google.com/maps/documentation/places/web-service/data-fields and usage-and-billing): a
 * request is billed at the highest SKU of the requested fields; websiteUri and nationalPhoneNumber /
 * internationalPhoneNumber are “Text Search Enterprise” fields, whose free quota is 1,000 requests per month. Each
 * request is reserved in api_quota BEFORE sending, under an adjustable cap of 900 at most (800 by default): the tool
 * cannot exceed the free quota.
 *
 * Google terms: only the place identifier (place id) may be kept without limit; the raw response is not kept in the
 * source cache.
 */
import { fetchJson, HttpError, normalizePhone, simplifyText } from '../../../../sdk/server.js';
import { env } from '../env.js';
import { distanceMeters } from './area-logic.js';
import { OK, type SourceDefinition, unavailable } from './registry.js';
import { reserveQuota } from './store.js';
import type { SourceRecord } from './types.js';

const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
export const GOOGLE_LICENSE = 'Google Maps Platform (conditions de service Google)';

/** Requested fields: all at Enterprise level at most (no Atmosphere: neither reviews nor rating) */
export const GOOGLE_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.businessStatus',
  'places.googleMapsUri',
  'places.websiteUri',
  'places.internationalPhoneNumber',
].join(',');

export interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  businessStatus?: string;
  googleMapsUri?: string;
  websiteUri?: string;
  internationalPhoneNumber?: string;
}

export function googleAvailable(): boolean {
  return !!env.googlePlacesApiKey;
}

/**
 * Is the Google place really the business we are looking for? Within 300 m if it has coordinates, and a similar name
 * (one contains the other, or a significant word in common). Pure, tested in google.spec.ts.
 */
export function googleMatches(
  place: GooglePlace,
  wanted: { name: string; latitude: number | null; longitude: number | null },
): boolean {
  const name = simplifyText(place.displayName?.text);
  const target = simplifyText(wanted.name);
  if (!name || !target) return false;
  const words = (value: string) => new Set(value.split(' ').filter((word) => word.length >= 4));
  const nameOk =
    name.includes(target) ||
    target.includes(name) ||
    [...words(target)].some((word) => words(name).has(word));
  if (!nameOk) return false;
  const { latitude, longitude } = place.location ?? {};
  if (
    wanted.latitude !== null &&
    wanted.longitude !== null &&
    typeof latitude === 'number' &&
    typeof longitude === 'number'
  ) {
    return (
      distanceMeters(
        { latitude, longitude },
        { latitude: wanted.latitude, longitude: wanted.longitude },
      ) <= 300
    );
  }
  return true;
}

/** Google place → record; pure, tested in google.spec.ts */
export function googleRecord(place: GooglePlace, country: string | null): SourceRecord | null {
  const name = place.displayName?.text?.trim();
  if (!place.id || !name) return null;
  return {
    source: 'google',
    externalId: place.id,
    name,
    entityType: null,
    category: null,
    website: place.websiteUri ?? null,
    phone: place.internationalPhoneNumber
      ? normalizePhone(place.internationalPhoneNumber, country)
      : null,
    email: null,
    address: place.formattedAddress ?? null,
    postcode: null,
    city: null,
    country,
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
    siret: null,
    closed: place.businessStatus === 'CLOSED_PERMANENTLY',
    confidence: null,
    url: place.googleMapsUri ?? null,
    license: GOOGLE_LICENSE,
  };
}

export type GoogleLookup =
  | { status: 'found'; record: SourceRecord }
  | { status: 'not_found' | 'quota' | 'disabled' }
  | { status: 'error'; message: string };

/** One Text Search request for a candidate, if the monthly quota allows it */
export async function googleLookup(
  candidate: {
    name: string;
    city: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    /** Google type (`car_repair`), to prefer this place over a namesake */
    type?: string | null;
  },
  monthlyCap: number,
): Promise<GoogleLookup> {
  const key = env.googlePlacesApiKey;
  if (!key) return { status: 'disabled' };
  if (!reserveQuota('google', monthlyCap)) return { status: 'quota' };
  const body: Record<string, unknown> = {
    textQuery: [candidate.name, candidate.city].filter(Boolean).join(' '),
    pageSize: 1,
    languageCode: 'fr',
  };
  if (candidate.type)
    Object.assign(body, { includedType: candidate.type, strictTypeFiltering: false });
  if (candidate.country) body.regionCode = candidate.country.toLowerCase();
  if (candidate.latitude !== null && candidate.longitude !== null)
    body.locationBias = {
      circle: {
        center: { latitude: candidate.latitude, longitude: candidate.longitude },
        radius: 500,
      },
    };
  try {
    const data = await fetchJson<{ places?: GooglePlace[] }>(SEARCH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': key,
        'x-goog-fieldmask': GOOGLE_FIELD_MASK,
      },
      body: JSON.stringify(body),
      timeoutMs: 15_000,
    });
    const place = data.places?.[0];
    if (!place || !googleMatches(place, candidate)) return { status: 'not_found' };
    const record = googleRecord(place, candidate.country);
    return record ? { status: 'found', record } : { status: 'not_found' };
  } catch (error) {
    // A type Google does not know: we ask again without it
    if (candidate.type && error instanceof HttpError && error.status === 400)
      return googleLookup({ ...candidate, type: null }, monthlyCap);
    return { status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

export const googleSource: SourceDefinition = {
  id: 'google',
  name: 'Google',
  type: 'builtin',
  completesOnly: true,
  enabledByDefault: false,
  availability: () =>
    googleAvailable() ? OK : unavailable('Il manque ta clé Google', 'GOOGLE_PLACES_API_KEY'),
  rank: { name: 20, website: 20, phone: 10, address: 30, location: 20 },
};
