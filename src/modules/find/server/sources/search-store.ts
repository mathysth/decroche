/**
 * Source data specific to a search: chosen sources, run statistics, pool of free candidates (discovery_pool) and fields
 * of candidates that came from sources (origins_json, field_sources_json…).
 */
import { and, asc, count, desc, eq } from 'drizzle-orm';

import { coalesce, jsonValue, liveLeads } from '../../../../sdk/database.js';
import { db, nowIso } from '../../../../sdk/server.js';
import type {
  DiscoveryOrigin,
  DiscoverySourceId,
  SearchSourceStats,
  SearchSourcesSelection,
} from '../../shared/types.js';
import { discoveryItems, discoveryPool, discoverySearches } from '../schema.js';
import type { MergedCandidate } from './merge.js';

export type PoolState = 'waiting' | 'inserted' | 'filtered' | 'duplicate';

export interface PoolEntry {
  id: number;
  searchId: number;
  candidate: MergedCandidate;
  keys: string[];
  score: number;
  state: PoolState;
  reason: string | null;
  itemId: number | null;
}

const toEntry = (row: typeof discoveryPool.$inferSelect): PoolEntry => ({
  id: row.id,
  searchId: row.search_id,
  candidate: JSON.parse(row.data_json) as MergedCandidate,
  keys: JSON.parse(row.keys_json) as string[],
  score: row.score,
  state: row.state,
  reason: row.reason,
  itemId: row.item_id,
});

export function poolEntries(searchId: number, state?: PoolState): PoolEntry[] {
  const rows = db()
    .select()
    .from(discoveryPool)
    .where(
      and(
        eq(discoveryPool.search_id, searchId),
        state ? eq(discoveryPool.state, state) : undefined,
      ),
    )
    .orderBy(desc(discoveryPool.score), asc(discoveryPool.id))
    .all();
  return rows.map(toEntry);
}

export function insertPoolEntry(input: {
  searchId: number;
  candidate: MergedCandidate;
  keys: string[];
  score: number;
  state: PoolState;
  reason: string | null;
  itemId?: number | null;
}): number {
  const now = nowIso();
  return db()
    .insert(discoveryPool)
    .values({
      search_id: input.searchId,
      data_json: JSON.stringify(input.candidate),
      keys_json: JSON.stringify(input.keys),
      score: input.score,
      state: input.state,
      reason: input.reason,
      item_id: input.itemId ?? null,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: discoveryPool.id })
    .get().id;
}

export function updatePoolEntry(
  id: number,
  fields: Partial<{
    candidate: MergedCandidate;
    keys: string[];
    score: number;
    state: PoolState;
    reason: string | null;
    itemId: number | null;
  }>,
): void {
  const { candidate, keys, score, state, reason, itemId } = fields;
  // A field left undefined is not touched
  db()
    .update(discoveryPool)
    .set({
      data_json: candidate && JSON.stringify(candidate),
      keys_json: keys && JSON.stringify(keys),
      score,
      state,
      reason,
      item_id: itemId,
      updated_at: nowIso(),
    })
    .where(eq(discoveryPool.id, id))
    .run();
}

export function poolCounts(searchId: number): SearchSourceStats['pool'] {
  const rows = db()
    .select({ state: discoveryPool.state, n: count() })
    .from(discoveryPool)
    .where(eq(discoveryPool.search_id, searchId))
    .groupBy(discoveryPool.state)
    .all();
  const countOf = (state: PoolState) => rows.find((row) => row.state === state)?.n ?? 0;
  return {
    total: rows.reduce((sum, row) => sum + row.n, 0),
    waiting: countOf('waiting'),
    inserted: countOf('inserted'),
    filtered: countOf('filtered'),
    duplicates: countOf('duplicate'),
  };
}

// --- Chosen sources and statistics of a search ----------------------------------------------------------------------

export function storedSelection(searchId: number): Partial<SearchSourcesSelection> | null {
  const row = db()
    .select({ sources_json: discoverySearches.sources_json })
    .from(discoverySearches)
    .where(eq(discoverySearches.id, searchId))
    .get();
  if (!row?.sources_json) return null;
  try {
    return JSON.parse(row.sources_json) as Partial<SearchSourcesSelection>;
  } catch {
    return null;
  }
}

export function saveSelection(searchId: number, selection: SearchSourcesSelection): void {
  db()
    .update(discoverySearches)
    .set({ sources_json: JSON.stringify(selection), updated_at: nowIso() })
    .where(eq(discoverySearches.id, searchId))
    .run();
}

export const emptyStats = (): SearchSourceStats => ({
  area: null,
  areaError: null,
  sources: [],
  pool: { total: 0, waiting: 0, inserted: 0, filtered: 0, duplicates: 0 },
  googleEnriched: 0,
  updatedAt: null,
});

export function storedStats(searchId: number): SearchSourceStats {
  const row = db()
    .select({ source_stats_json: discoverySearches.source_stats_json })
    .from(discoverySearches)
    .where(eq(discoverySearches.id, searchId))
    .get();
  let stats = emptyStats();
  if (row?.source_stats_json) {
    try {
      stats = { ...stats, ...(JSON.parse(row.source_stats_json) as SearchSourceStats) };
    } catch {
      // damaged statistics: start from zero
    }
  }
  return { ...stats, pool: poolCounts(searchId) };
}

export function saveStats(searchId: number, stats: SearchSourceStats): void {
  db()
    .update(discoverySearches)
    .set({ source_stats_json: JSON.stringify({ ...stats, updatedAt: nowIso() }) })
    .where(eq(discoverySearches.id, searchId))
    .run();
}

// --- Candidate fields that came from sources ------------------------------------------------------------------------

const ITEM_SOURCE = {
  id: discoveryItems.id,
  search_id: discoveryItems.search_id,
  name: discoveryItems.name,
  website: discoveryItems.website,
  city: discoveryItems.city,
  country: discoveryItems.country,
  phone: discoveryItems.phone,
  email: discoveryItems.email,
  siret: discoveryItems.siret,
  address: discoveryItems.address,
  latitude: discoveryItems.latitude,
  longitude: discoveryItems.longitude,
  status: discoveryItems.status,
  origins_json: discoveryItems.origins_json,
  field_sources_json: discoveryItems.field_sources_json,
};
export type ItemSourceRow = Pick<typeof discoveryItems.$inferSelect, keyof typeof ITEM_SOURCE>;

export function itemSourceRows(searchId?: number): ItemSourceRow[] {
  return db()
    .select(ITEM_SOURCE)
    .from(discoveryItems)
    .where(searchId === undefined ? undefined : eq(discoveryItems.search_id, searchId))
    .all();
}

export function setItemSourceFields(
  itemId: number,
  fields: Partial<{
    origins: DiscoveryOrigin[];
    fieldSources: Record<string, DiscoverySourceId>;
    phone: string | null;
    email: string | null;
    siret: string | null;
    address: string | null;
    website: string | null;
    domain: string | null;
    latitude: number | null;
    longitude: number | null;
  }>,
): void {
  const { origins, fieldSources, ...columns } = fields;
  const changes = {
    ...columns,
    origins_json: origins && JSON.stringify(origins),
    field_sources_json: fieldSources && JSON.stringify(fieldSources),
  };
  if (Object.values(changes).every((value) => value === undefined)) return;
  db()
    .update(discoveryItems)
    .set({ ...changes, updated_at: nowIso() })
    .where(eq(discoveryItems.id, itemId))
    .run();
}

/** Existing leads with their identifiers, SIRET and name + city included (source deduplication) */
export function leadIdentityRows(): {
  id: number;
  name: string | null;
  city: string | null;
  site_key: string | null;
  phone_key: string | null;
  email: string | null;
  siret: string | null;
}[] {
  return db()
    .select({
      id: liveLeads.id,
      name: liveLeads.name,
      city: liveLeads.city,
      site_key: liveLeads.site_key,
      phone_key: liveLeads.phone_key,
      email: liveLeads.email,
      siret: coalesce<string | null>(
        jsonValue(liveLeads.siret_check_json, '$.siret'),
        jsonValue(liveLeads.record_json, '$.siret'),
      ),
    })
    .from(liveLeads)
    .all();
}
