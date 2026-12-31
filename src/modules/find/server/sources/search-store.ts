/**
 * Données des sources propres à une recherche : sources choisies, statistiques du déroulé, réserve de
 * candidats gratuits (discovery_pool) et champs des candidats venus des sources (origins_json, field_sources_json…).
 */
import { db, nowIso } from '../../../../sdk/server.js';
import type {
  DiscoveryOrigin,
  DiscoverySourceId,
  SearchSourceStats,
  SearchSourcesSelection,
} from '../../shared/types.js';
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

interface PoolRow {
  id: number;
  search_id: number;
  data_json: string;
  keys_json: string;
  score: number;
  state: PoolState;
  reason: string | null;
  item_id: number | null;
}

const toEntry = (row: PoolRow): PoolEntry => ({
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
  const rows = (state
    ? db()
        .prepare(
          'SELECT * FROM discovery_pool WHERE search_id = ? AND state = ? ORDER BY score DESC, id ASC',
        )
        .all(searchId, state)
    : db()
        .prepare('SELECT * FROM discovery_pool WHERE search_id = ? ORDER BY score DESC, id ASC')
        .all(searchId)) as unknown as PoolRow[];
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
  const result = db()
    .prepare(
      `INSERT INTO discovery_pool (search_id, data_json, keys_json, score, state, reason, item_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.searchId,
      JSON.stringify(input.candidate),
      JSON.stringify(input.keys),
      input.score,
      input.state,
      input.reason,
      input.itemId ?? null,
      now,
      now,
    );
  return Number(result.lastInsertRowid);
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
  const columns: [string, string | number | null][] = [];
  if (fields.candidate) columns.push(['data_json', JSON.stringify(fields.candidate)]);
  if (fields.keys) columns.push(['keys_json', JSON.stringify(fields.keys)]);
  if (fields.score !== undefined) columns.push(['score', fields.score]);
  if (fields.state) columns.push(['state', fields.state]);
  if (fields.reason !== undefined) columns.push(['reason', fields.reason]);
  if (fields.itemId !== undefined) columns.push(['item_id', fields.itemId]);
  columns.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE discovery_pool SET ${columns.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...columns.map(([, value]) => value), id);
}

export function poolCounts(searchId: number): SearchSourceStats['pool'] {
  const rows = db()
    .prepare('SELECT state, COUNT(*) AS n FROM discovery_pool WHERE search_id = ? GROUP BY state')
    .all(searchId) as { state: PoolState; n: number }[];
  const count = (state: PoolState) => rows.find((row) => row.state === state)?.n ?? 0;
  return {
    total: rows.reduce((sum, row) => sum + row.n, 0),
    waiting: count('waiting'),
    inserted: count('inserted'),
    filtered: count('filtered'),
    duplicates: count('duplicate'),
  };
}

// --- Sources choisies et statistiques d'une recherche ----------------------------------------------------------------

export function storedSelection(searchId: number): Partial<SearchSourcesSelection> | null {
  const row = db()
    .prepare('SELECT sources_json FROM discovery_searches WHERE id = ?')
    .get(searchId) as { sources_json: string | null } | undefined;
  if (!row?.sources_json) return null;
  try {
    return JSON.parse(row.sources_json) as Partial<SearchSourcesSelection>;
  } catch {
    return null;
  }
}

export function saveSelection(searchId: number, selection: SearchSourcesSelection): void {
  db()
    .prepare('UPDATE discovery_searches SET sources_json = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(selection), nowIso(), searchId);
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
    .prepare('SELECT source_stats_json FROM discovery_searches WHERE id = ?')
    .get(searchId) as { source_stats_json: string | null } | undefined;
  let stats = emptyStats();
  if (row?.source_stats_json) {
    try {
      stats = { ...stats, ...(JSON.parse(row.source_stats_json) as SearchSourceStats) };
    } catch {
      // statistiques abîmées : on repart de zéro
    }
  }
  return { ...stats, pool: poolCounts(searchId) };
}

export function saveStats(searchId: number, stats: SearchSourceStats): void {
  db()
    .prepare('UPDATE discovery_searches SET source_stats_json = ? WHERE id = ?')
    .run(JSON.stringify({ ...stats, updatedAt: nowIso() }), searchId);
}

// --- Champs d'un candidat venus des sources -------------------------------------------------------------------------

export interface ItemSourceRow {
  id: number;
  search_id: number;
  name: string;
  website: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  siret: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  origins_json: string | null;
  field_sources_json: string | null;
}

export function itemSourceRows(searchId?: number): ItemSourceRow[] {
  const sql = `SELECT id, search_id, name, website, city, country, phone, email, siret, address, latitude, longitude,
    status, origins_json, field_sources_json FROM discovery_items`;
  return (searchId === undefined
    ? db().prepare(sql).all()
    : db().prepare(`${sql} WHERE search_id = ?`).all(searchId)) as unknown as ItemSourceRow[];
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
  const columns: [string, string | number | null][] = [];
  if (fields.origins) columns.push(['origins_json', JSON.stringify(fields.origins)]);
  if (fields.fieldSources)
    columns.push(['field_sources_json', JSON.stringify(fields.fieldSources)]);
  for (const key of [
    'phone',
    'email',
    'siret',
    'address',
    'website',
    'domain',
    'latitude',
    'longitude',
  ] as const) {
    if (fields[key] !== undefined) columns.push([key, fields[key]]);
  }
  if (columns.length === 0) return;
  columns.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE discovery_items SET ${columns.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...columns.map(([, value]) => value), itemId);
}

/** Prospects existants avec leurs identifiants, SIRET et nom + ville compris (dédoublonnage des sources) */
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
    .prepare(
      `SELECT id, name, city, site_key, phone_key, email,
        COALESCE(json_extract(siret_check_json, '$.siret'), json_extract(record_json, '$.siret')) AS siret
       FROM live_leads AS leads`,
    )
    .all() as unknown as ReturnType<typeof leadIdentityRows>;
}
