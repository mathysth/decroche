/**
 * Forme commune des fiches reçues des sources de données gratuites. Chaque connecteur (Sirene, OSM, Overture,
 * Foursquare, Google) rend des SourceRecord ; la fusion (merge.ts) les regroupe en candidats.
 */
import { EVERY_KIND, leadKinds } from '../../../../sdk/server.js';
import type {
  DiscoveryEntityType,
  FreeSourceId,
  ResolvedArea,
  SourcesConfig,
  TermsByKind,
} from '../../shared/types.js';

/** Un type d'établissement (shared/trade.ts) */
export type EntityKind = string;

/** Une fiche d'une source, normalisée */
export interface SourceRecord {
  source: FreeSourceId;
  /** Identifiant stable dans la source (SIRET, node/123, GERS id…) */
  externalId: string;
  name: string;
  entityType: EntityKind | null;
  /** Catégorie dans la source, lisible (« NAF 90.04Z Gestion de salles de spectacles », « amenity=music_venue ») */
  category: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  /** Adresse sur une ligne (rue, code postal, ville) */
  address: string | null;
  postcode: string | null;
  city: string | null;
  /** Code pays ISO 3166-1 alpha-2 */
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  siret: string | null;
  /** Fermé selon la source (établissement fermé, operating_status, date_closed, disused…) */
  closed: boolean;
  /** Indice de confiance de la source (0 à 1), s'il existe */
  confidence: number | null;
  /** Page publique de la fiche */
  url: string | null;
  license: string;
}

/** Ce qu'un connecteur reçoit pour une recherche */
export interface SourceQuery {
  area: ResolvedArea;
  /** Types d'établissements visés */
  kinds: EntityKind[];
  config: SourcesConfig;
  /** Mots à chercher dans les noms pour les types que cette source ne sait pas nommer autrement */
  words: TermsByKind;
  /** Ce qu'on cherche, dit simplement : pour une source qui ne connaît que des mots */
  queries: { text: string; kind: EntityKind | null }[];
}

export interface SourceResult {
  records: SourceRecord[];
  /** Détail lisible (« 3 requêtes, 2 pages ») */
  detail: string | null;
}

/** Erreur prévue d'un connecteur (zone trop large, clé absente…) : la source est passée, sans échec de la recherche */
export class SourceSkipped extends Error {}

export const kindsOf = (entityType: DiscoveryEntityType): EntityKind[] =>
  entityType === EVERY_KIND ? leadKinds().map(({ id }) => id) : [entityType];
