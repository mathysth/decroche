/**
 * Common shape of the records received from the free data sources. Each connector (Sirene, OSM, Overture, Foursquare,
 * Google) returns SourceRecord objects; the merge (merge.ts) groups them into candidates.
 */
import { EVERY_KIND, leadKinds } from '../../../../sdk/server.js';
import type {
  DiscoveryEntityType,
  FreeSourceId,
  ResolvedArea,
  SourcesConfig,
  TermsByKind,
} from '../../shared/types.js';

/** A business type (shared/trade.ts) */
export type EntityKind = string;

/** A record from a source, normalized */
export interface SourceRecord {
  source: FreeSourceId;
  /** Stable identifier in the source (SIRET, node/123, GERS id…) */
  externalId: string;
  name: string;
  entityType: EntityKind | null;
  /** Category in the source, readable (“NAF 90.04Z Gestion de salles de spectacles”, “amenity=music_venue”) */
  category: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  /** Address on one line (street, postal code, city) */
  address: string | null;
  postcode: string | null;
  city: string | null;
  /** ISO 3166-1 alpha-2 country code */
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  siret: string | null;
  /** Closed according to the source (business closed, operating_status, date_closed, disused…) */
  closed: boolean;
  /** Confidence index of the source (0 to 1), if any */
  confidence: number | null;
  /** Public page of the record */
  url: string | null;
  license: string;
}

/** What a connector receives for a search */
export interface SourceQuery {
  area: ResolvedArea;
  /** Targeted business types */
  kinds: EntityKind[];
  config: SourcesConfig;
  /** Words to search for in names for the types this source cannot name any other way */
  words: TermsByKind;
  /** What we are looking for, said simply: for a source that only knows words */
  queries: { text: string; kind: EntityKind | null }[];
}

export interface SourceResult {
  records: SourceRecord[];
  /** Readable detail (“3 queries, 2 pages”) */
  detail: string | null;
}

/** Expected error of a connector (area too large, missing key…): the source is skipped, without failing the search */
export class SourceSkipped extends Error {}

export const kindsOf = (entityType: DiscoveryEntityType): EntityKind[] =>
  entityType === EVERY_KIND ? leadKinds().map(({ id }) => id) : [entityType];
