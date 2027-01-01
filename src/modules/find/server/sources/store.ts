/**
 * Our database of businesses and the source cache: normalized records (source_records), responses reused for cacheDays
 * (source_queries), geocoding (geocode_cache) and quota counter (api_quota).
 */
import { createHash } from 'node:crypto';

import { db, nowIso, transaction } from '../../../../sdk/server.js';

import type { FreeSourceId, ResolvedArea } from '../../shared/types.js';
import type { SourceRecord } from './types.js';

const recordKey = (record: Pick<SourceRecord, 'source' | 'externalId'>) =>
  `${record.source}:${record.externalId}`;

/** Saves (or updates) the received records; raw: raw extract from the source, kept for later */
export function saveRecords(records: readonly SourceRecord[], raw?: (r: SourceRecord) => unknown) {
  if (records.length === 0) return;
  const now = nowIso();
  const statement = db().prepare(
    `INSERT INTO source_records (source, external_id, name, latitude, longitude, country, data_json, raw_json, license,
      fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source, external_id) DO UPDATE SET name = excluded.name, latitude = excluded.latitude,
      longitude = excluded.longitude, country = excluded.country, data_json = excluded.data_json,
      raw_json = COALESCE(excluded.raw_json, source_records.raw_json), license = excluded.license,
      fetched_at = excluded.fetched_at`,
  );
  transaction(() => {
    for (const record of records) {
      const extract = raw?.(record);
      statement.run(
        record.source,
        record.externalId,
        record.name,
        record.latitude,
        record.longitude,
        record.country,
        JSON.stringify(record),
        extract === undefined ? null : JSON.stringify(extract).slice(0, 20_000),
        record.license,
        now,
      );
    }
  });
}

export function loadRecords(keys: readonly string[]): SourceRecord[] {
  const records: SourceRecord[] = [];
  const statement = db().prepare(
    'SELECT data_json FROM source_records WHERE source = ? AND external_id = ?',
  );
  for (const key of keys) {
    const index = key.indexOf(':');
    const row = statement.get(key.slice(0, index), key.slice(index + 1)) as
      { data_json: string } | undefined;
    if (row) records.push(JSON.parse(row.data_json) as SourceRecord);
  }
  return records;
}

export function queryKey(source: FreeSourceId, params: unknown): string {
  return `${source}:${createHash('sha256').update(JSON.stringify(params)).digest('hex').slice(0, 32)}`;
}

/** Cached response still valid: the saved records, otherwise null */
export function cachedQuery(
  key: string,
): { records: SourceRecord[]; detail: string | null; fetchedAt: string } | null {
  const row = db()
    .prepare(
      'SELECT record_keys_json, detail, fetched_at, expires_at FROM source_queries WHERE key = ?',
    )
    .get(key) as
    | { record_keys_json: string; detail: string | null; fetched_at: string; expires_at: string }
    | undefined;
  if (!row || row.expires_at <= nowIso()) return null;
  return {
    records: loadRecords(JSON.parse(row.record_keys_json) as string[]),
    detail: row.detail,
    fetchedAt: row.fetched_at,
  };
}

export function saveQuery(input: {
  key: string;
  source: FreeSourceId;
  params: unknown;
  records: readonly SourceRecord[];
  detail: string | null;
  ttlDays: number;
}): void {
  const now = new Date();
  db()
    .prepare(
      `INSERT INTO source_queries (key, source, params_json, record_keys_json, detail, fetched_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET params_json = excluded.params_json, record_keys_json = excluded.record_keys_json,
        detail = excluded.detail, fetched_at = excluded.fetched_at, expires_at = excluded.expires_at`,
    )
    .run(
      input.key,
      input.source,
      JSON.stringify(input.params),
      JSON.stringify(input.records.map(recordKey)),
      input.detail,
      now.toISOString(),
      new Date(now.getTime() + input.ttlDays * 86_400_000).toISOString(),
    );
}

/** Small technical values kept for a long time (Overture file index, latest Foursquare release) */
export function cachedValue<T>(key: string, maxAgeMs: number): T | null {
  const row = db()
    .prepare('SELECT result_json, fetched_at FROM geocode_cache WHERE query = ?')
    .get(`value:${key}`) as { result_json: string | null; fetched_at: string } | undefined;
  if (!row?.result_json || Date.now() - Date.parse(row.fetched_at) > maxAgeMs) return null;
  return JSON.parse(row.result_json) as T;
}

export function saveValue(key: string, value: unknown): void {
  db()
    .prepare(
      `INSERT INTO geocode_cache (query, result_json, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT (query) DO UPDATE SET result_json = excluded.result_json, fetched_at = excluded.fetched_at`,
    )
    .run(`value:${key}`, JSON.stringify(value), nowIso());
}

const GEOCODE_MAX_AGE_MS = 90 * 86_400_000;

/** Already geocoded area (90 days); undefined if never requested, null if Nominatim found nothing */
export function cachedGeocode(query: string): ResolvedArea | null | undefined {
  const row = db()
    .prepare('SELECT result_json, fetched_at FROM geocode_cache WHERE query = ?')
    .get(`geo:${query}`) as { result_json: string | null; fetched_at: string } | undefined;
  if (!row || Date.now() - Date.parse(row.fetched_at) > GEOCODE_MAX_AGE_MS) return undefined;
  return row.result_json ? (JSON.parse(row.result_json) as ResolvedArea) : null;
}

export function saveGeocode(query: string, area: ResolvedArea | null): void {
  db()
    .prepare(
      `INSERT INTO geocode_cache (query, result_json, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT (query) DO UPDATE SET result_json = excluded.result_json, fetched_at = excluded.fetched_at`,
    )
    .run(`geo:${query}`, area ? JSON.stringify(area) : null, nowIso());
}

// --- Quota
// ------------------------------------------------------------------------------------------------------------

export const currentMonth = (date = new Date()) => date.toISOString().slice(0, 7);

export function quotaUsed(source: FreeSourceId, month = currentMonth()): number {
  const row = db()
    .prepare('SELECT used FROM api_quota WHERE source = ? AND month = ?')
    .get(source, month) as { used: number } | undefined;
  return row?.used ?? 0;
}

/**
 * Reserves a request in the monthly quota, BEFORE sending it: false if the cap is reached. The increment is done in a
 * single conditional SQL statement (no request can exceed the cap, even in parallel).
 */
export function reserveQuota(source: FreeSourceId, cap: number, month = currentMonth()): boolean {
  db()
    .prepare('INSERT INTO api_quota (source, month, used) VALUES (?, ?, 0) ON CONFLICT DO NOTHING')
    .run(source, month);
  const result = db()
    .prepare('UPDATE api_quota SET used = used + 1 WHERE source = ? AND month = ? AND used < ?')
    .run(source, month, cap);
  return Number(result.changes) === 1;
}
