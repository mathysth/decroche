/** Une source que tu ajoutes : l'adresse d'un service, ce qu'on lui demande, et où lire chaque chose dans sa réponse */
import type { DiscoverySourceId } from './types.js';

/** Ce qu'on sait lire d'un client trouvé, dans l'ordre d'affichage. Seul le nom est obligatoire. */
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

/** Chemin dans la réponse, une clé par étage : ['contact', 'phones', '0'] */
export type FieldPath = string[];
export type FieldMapping = Partial<Record<OwnField, FieldPath>>;

/** Remplacées dans l'adresse et dans le contenu envoyé */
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
  /** « https://api.exemple.fr/search?q={query}&near={city} » */
  url: string;
  method: 'GET' | 'POST';
  /** Du JSON, pour POST ; vide sinon */
  body: string;
  /** Où va la clé ; `name` : le nom de l'en-tête ou du paramètre */
  auth: { place: KeyPlace; name: string };
  /** Où est la liste ; vide : la réponse est la liste */
  listPath: FieldPath;
  mapping: FieldMapping;
  /** Certaines comptent les pages à partir de 0 */
  firstPage: 0 | 1;
  /** Vaut pour {limit} */
  pageSize: number;
  maxPages: number;
}
export const MAX_PAGES = 20;
export const MAX_PAGE_SIZE = 200;

export interface OwnSource {
  id: DiscoverySourceId;
  name: string;
  config: OwnSourceConfig;
  /** Une clé est gardée ; jamais la clé elle-même */
  hasKey: boolean;
  /** Ses derniers caractères, si elle est assez longue */
  keyHint: string;
  /** La clé n'est plus lisible : il faut la retaper */
  keyLost: boolean;
}

export interface OwnSourceInput {
  name: string;
  config: OwnSourceConfig;
  /** Absente : on garde celle d'avant. Null : on l'enlève. */
  key?: string | null;
}

/** Un essai, avant d'enregistrer */
export interface OwnSourceTestInput {
  config: Pick<OwnSourceConfig, 'url' | 'method' | 'body' | 'auth' | 'firstPage' | 'pageSize'>;
  key?: string | null;
  /** La source qu'on modifie : sa clé sert si aucune n'est tapée */
  id?: DiscoverySourceId;
  query: string;
  city: string;
}
/** Une liste vue dans la réponse, la plus probable d'abord */
export interface FoundList {
  path: FieldPath;
  count: number;
  /** Ce que contiennent les premières fiches : une valeur par fiche, null si elle ne l'a pas */
  fields: { path: FieldPath; values: (string | null)[] }[];
  /** Ce qu'on a cru reconnaître */
  mapping: FieldMapping;
}
export interface OwnSourceTest {
  lists: FoundList[];
}

export const pathKey = (path: FieldPath): string => JSON.stringify(path);
/** « contact, phones, 1 » : un rang se dit à partir de 1 */
export const pathText = (path: FieldPath): string =>
  path.map((step) => (/^\d+$/.test(step) ? String(Number(step) + 1) : step)).join(' › ');

/** Variables écrites dans un texte, connues ou non */
export const variablesIn = (text: string): string[] => [
  ...new Set([...text.matchAll(/\{([a-z_]{1,30})\}/gi)].map(([, name]) => name!)),
];
