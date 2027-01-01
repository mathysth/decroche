/**
 * Source registry. A source is described once (name, needs, place in the merge) and everything else (choice for a
 * search, cache, merge, statistics, interface) reads this list. The built-in ones register on load (builtin.ts); those
 * added from Settings → Sources and remote modules come in through `registerSourceProvider`, reread on each use. No
 * dependencies, tested in registry.spec.ts.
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
  /** Finds new clients with `fetch`; false for Google, which completes, and for web search, which is separate */
  fetch?: (query: SourceQuery) => Promise<SourceResult>;
  /** Google: finds nothing on its own */
  completesOnly?: boolean;
  /** Can only read a city or a department (`maxAreaDegrees`) */
  needsSmallArea?: boolean;
  enabledByDefault: boolean;
  availability: () => SourceAvailability | Promise<SourceAvailability>;
  /** Its place for each piece of data when several sources give it: the smallest wins. Absent: it does not give it. */
  rank: Partial<Record<MergeField, number>>;
  /** Says that a company exists, not how to reach it: its records alone come after the others */
  registerOnly?: boolean;
  /** What changes its response: the cache key. Never an API key. */
  cacheParams?: (query: SourceQuery) => unknown;
}

/** Without “:”, which separates a source from its records in the database */
const SOURCE_ID = /^[a-z][a-z0-9-]{0,59}$/;
export const isSourceId = (id: string): boolean => SOURCE_ID.test(id);

const builtin = new Map<string, SourceDefinition>();
const providers: (() => readonly SourceDefinition[])[] = [];

export function registerSource(source: SourceDefinition): void {
  if (!isSourceId(source.id)) throw new Error(`Source « ${source.id} » : identifiant refusé`);
  if (builtin.has(source.id)) throw new Error(`Source « ${source.id} » déjà rangée`);
  builtin.set(source.id, source);
}
/** A list that changes while the application is running */
export function registerSourceProvider(list: () => readonly SourceDefinition[]): void {
  providers.push(list);
}

/** In display order: the built-in ones, then yours */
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
/** A deleted source keeps its name on the clients it found */
export function provideRemovedNames(read: (id: string) => string | null): void {
  removedName = read;
}
export const sourceName = (id: string): string =>
  findSource(id)?.name ?? removedName(id) ?? 'Source retirée';

/** A removed source ranks after all the others, without losing anything it provided */
const LAST = 1_000;
export function rankOf(id: FreeSourceId, field: MergeField): number | null {
  const source = findSource(id);
  return source ? (source.rank[field] ?? null) : LAST;
}

/** Rank of an added source: its contact details first, that is why it was added; the registers keep the address */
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
