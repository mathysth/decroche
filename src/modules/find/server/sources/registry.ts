/**
 * Registre des sources. Une source s'y décrit une fois (nom, besoins, place dans la fusion) et tout le reste (choix d'une
 * recherche, cache, fusion, statistiques, interface) lit cette liste. Celles d'ici s'y rangent au chargement (builtin.ts) ;
 * celles ajoutées depuis Réglages → Sources et les modules distants arrivent par `registerSourceProvider`, relu à chaque
 * usage. Aucune dépendance, testé dans registry.spec.ts.
 */
import type {
  FreeSourceId,
  SourceAvailability,
  SourceInfo,
  SourcesConfig,
  SourceType,
} from '../../shared/types.js';
import type { SourceQuery, SourceResult } from './types.js';

export const MERGE_FIELDS = [
  'name',
  'website',
  'phone',
  'email',
  'address',
  'siret',
  'location',
] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];

export interface SourceDefinition {
  id: string;
  name: string;
  type: SourceType;
  /** Trouve de nouveaux clients avec `fetch` ; faux pour Google, qui complète, et pour la recherche web, à part */
  fetch?: (query: SourceQuery) => Promise<SourceResult>;
  /** Google : ne trouve rien seul */
  completesOnly?: boolean;
  /** Ne sait lire qu'une ville ou un département (`maxAreaDegrees`) */
  needsSmallArea?: boolean;
  enabledByDefault: boolean;
  availability: () => SourceAvailability | Promise<SourceAvailability>;
  /** Sa place pour chaque donnée quand plusieurs sources la donnent : le plus petit l'emporte. Absent : elle ne la donne pas. */
  rank: Partial<Record<MergeField, number>>;
  /** Dit qu'une entreprise existe, pas comment la joindre : ses fiches seules passent après les autres */
  registerOnly?: boolean;
  /** Ce qui change sa réponse : la clé du cache. Jamais de clé d'API. */
  cacheParams?: (query: SourceQuery) => unknown;
}

/** Sans « : », qui sépare une source de ses fiches dans la base */
const SOURCE_ID = /^[a-z][a-z0-9-]{0,59}$/;
export const isSourceId = (id: string): boolean => SOURCE_ID.test(id);

const builtin = new Map<string, SourceDefinition>();
const providers: (() => readonly SourceDefinition[])[] = [];

export function registerSource(source: SourceDefinition): void {
  if (!isSourceId(source.id)) throw new Error(`Source « ${source.id} » : identifiant refusé`);
  if (builtin.has(source.id)) throw new Error(`Source « ${source.id} » déjà rangée`);
  builtin.set(source.id, source);
}
/** Une liste qui bouge pendant que l'application tourne */
export function registerSourceProvider(list: () => readonly SourceDefinition[]): void {
  providers.push(list);
}

/** Dans l'ordre d'affichage : celles d'ici, puis les tiennes */
export function allSources(): SourceDefinition[] {
  const sources = new Map(builtin);
  for (const list of providers)
    for (const source of list()) if (!sources.has(source.id)) sources.set(source.id, source);
  return [...sources.values()];
}
export const findSource = (id: string): SourceDefinition | undefined =>
  builtin.get(id) ?? allSources().find((source) => source.id === id);

export const sourceInfo = ({ id, name, type, completesOnly }: SourceDefinition): SourceInfo => ({
  id,
  name,
  type,
  finds: !completesOnly,
});

let removedName: (id: string) => string | null = () => null;
/** Une source supprimée garde son nom sur les clients qu'elle a trouvés */
export function provideRemovedNames(read: (id: string) => string | null): void {
  removedName = read;
}
export const sourceName = (id: string): string =>
  findSource(id)?.name ?? removedName(id) ?? 'Source retirée';

/** Une source retirée passe après toutes les autres, sans rien perdre de ce qu'elle a donné */
const LAST = 1_000;
export function rankOf(id: FreeSourceId, field: MergeField): number | null {
  const source = findSource(id);
  return source ? (source.rank[field] ?? null) : LAST;
}

/** Rang d'une source ajoutée : ses coordonnées d'abord, c'est pour elles qu'on l'a ajoutée ; les registres gardent l'adresse */
export const OWN_RANK: Record<MergeField, number> = {
  name: 25,
  website: 5,
  phone: 5,
  email: 5,
  address: 25,
  siret: 30,
  location: 25,
};

export const defaultEnabled = (): SourcesConfig['enabled'] =>
  Object.fromEntries(allSources().map(({ id, enabledByDefault }) => [id, enabledByDefault]));

export const roundedBox = ({ area }: Pick<SourceQuery, 'area'>): number[] =>
  area.bbox.map((value) => Number(value.toFixed(4)));

export const OK: SourceAvailability = { available: true, reason: null };
export const unavailable = (reason: string, missingKey?: string): SourceAvailability => ({
  available: false,
  reason,
  ...(missingKey ? { missingKey } : {}),
});
