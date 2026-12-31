/**
 * Google Places API (New), uniquement dans son quota gratuit, pour ENRICHIR un candidat (téléphone, site, ouvert ou
 * fermé) avant sa vérification. Désactivée sans GOOGLE_PLACES_API_KEY.
 *
 * Facturation (vérifiée sur developers.google.com/maps/documentation/places/web-service/data-fields et usage-and-billing) :
 * une requête est facturée au SKU le plus élevé des champs demandés ; websiteUri et nationalPhoneNumber /
 * internationalPhoneNumber sont des champs « Text Search Enterprise », dont le quota gratuit est de 1 000 requêtes par
 * mois. Chaque requête est réservée dans api_quota AVANT l'envoi, sous un plafond réglable de 900 au plus (800 par
 * défaut) : l'outil ne peut pas dépasser le quota gratuit.
 *
 * Conditions Google : seul l'identifiant de lieu (place id) peut être gardé sans limite ; on ne garde pas la réponse
 * brute dans le cache des sources.
 */
import { fetchJson, HttpError, normalizePhone, simplifyText } from '../../../../sdk/server.js';
import { env } from '../env.js';
import { distanceMeters } from './area-logic.js';
import { OK, type SourceDefinition, unavailable } from './registry.js';
import { reserveQuota } from './store.js';
import type { SourceRecord } from './types.js';

const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';
export const GOOGLE_LICENSE = 'Google Maps Platform (conditions de service Google)';

/** Champs demandés : tous au plus au niveau Enterprise (pas d'Atmosphere : ni avis ni note) */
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
 * Le lieu Google est-il bien l'établissement cherché ? À moins de 300 m s'il a des coordonnées, et un nom proche
 * (l'un contient l'autre ou un mot significatif commun). Pur, testé dans google.spec.ts.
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

/** Lieu Google → fiche ; pur, testé dans google.spec.ts */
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

/** Une requête Text Search pour un candidat, si le quota du mois le permet */
export async function googleLookup(
  candidate: {
    name: string;
    city: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    /** Type de Google (`car_repair`), pour préférer ce lieu à un homonyme */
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
    // Un type que Google ne connaît pas : on redemande sans lui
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
