/** A source you add: a service's address, what to ask it, and where to read each thing in its response */
import type { DiscoverySourceId } from './types.js';

/** What we can read about a found client, in display order. Only the name is required. */
export const OWN_FIELDS = [
  'name',
  'website',
  'phone',
  'email',
  'address',
  'postcode',
  'city',
  'country',
  'latitude',
  'longitude',
  'category',
  'siret',
  'url',
  'externalId',
] as const;
export type OwnField = (typeof OWN_FIELDS)[number];

/** Path in the response, one key per level: ['contact', 'phones', '0'] */
export type FieldPath = string[];
export type FieldMapping = Partial<Record<OwnField, FieldPath>>;

/** Replaced in the address and in the content sent */
export const VARIABLES = [
  'query',
  'city',
  'country',
  'lat',
  'lng',
  'radius',
  'radius_km',
  'limit',
  'page',
  'offset',
] as const;
export type Variable = (typeof VARIABLES)[number];

export const KEY_PLACES = ['none', 'header', 'bearer', 'query'] as const;
export type KeyPlace = (typeof KEY_PLACES)[number];

export interface OwnSourceConfig {
  /** “https://api.exemple.fr/search?q={query}&near={city}” */
  url: string;
  method: 'GET' | 'POST';
  /** JSON, for POST; empty otherwise */
  body: string;
  /** Where the key goes; `name`: the name of the header or parameter */
  auth: { place: KeyPlace; name: string };
  /** Where the list is; empty: the response is the list */
  listPath: FieldPath;
  mapping: FieldMapping;
  /** Some count pages from 0 */
  firstPage: 0 | 1;
  /** Value used for {limit} */
  pageSize: number;
  maxPages: number;
}
export const MAX_PAGES = 20;
export const MAX_PAGE_SIZE = 200;

export interface OwnSource {
  id: DiscoverySourceId;
  name: string;
  config: OwnSourceConfig;
  /** A key is stored; never the key itself */
  hasKey: boolean;
  /** Its last characters, if it is long enough */
  keyHint: string;
  /** The key can no longer be read: it has to be typed again */
  keyLost: boolean;
}

export interface OwnSourceInput {
  name: string;
  config: OwnSourceConfig;
  /** Absent: keep the previous one. Null: remove it. */
  key?: string | null;
}

/** A test run, before saving */
export interface OwnSourceTestInput {
  config: Pick<OwnSourceConfig, 'url' | 'method' | 'body' | 'auth' | 'firstPage' | 'pageSize'>;
  key?: string | null;
  /** The source being edited: its key is used if none is typed */
  id?: DiscoverySourceId;
  query: string;
  city: string;
}
/** A list seen in the response, most likely first */
export interface FoundList {
  path: FieldPath;
  count: number;
  /** What the first records contain: one value per record, null if it doesn't have it */
  fields: { path: FieldPath; values: (string | null)[] }[];
  /** What we think we recognised */
  mapping: FieldMapping;
}
export interface OwnSourceTest {
  lists: FoundList[];
}

export const pathKey = (path: FieldPath): string => JSON.stringify(path);
/** “contact, phones, 1”: positions are stated starting from 1 */
export const pathText = (path: FieldPath): string =>
  path.map((step) => (/^\d+$/.test(step) ? String(Number(step) + 1) : step)).join(' › ');

/** Variables written in a text, known or not */
export const variablesIn = (text: string): string[] => [
  ...new Set([...text.matchAll(/\{([a-z_]{1,30})\}/gi)].map(([, name]) => name!)),
];
