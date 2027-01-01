/**
 * Our database of businesses and the source cache: normalized records (source_records), responses reused for cacheDays
 * (source_queries), geocoding (geocode_cache) and quota counter (api_quota).
 */
import { createHash } from 'node:crypto';

import { and, eq, lt, sql } from 'drizzle-orm';

import { coalesce, excluded, excludedExcept } from '../../../../sdk/database.js';
import { db, nowIso, transaction } from '../../../../sdk/server.js';

import type { FreeSourceId, ResolvedArea } from '../../shared/types.js';
import { apiQuota, geocodeCache, sourceQueries, sourceRecords } from '../schema.js';
import type { SourceRecord } from './types.js';

const recordKey = (record: Pick<SourceRecord, 'source' | 'externalId'>) =>
  `${record.source}:${record.externalId}`;

/** Saves (or updates) the received records; raw: raw extract from the source, kept for later */
export function saveRecords(records: readonly SourceRecord[], raw?: (r: SourceRecord) => unknown) {
  if (records.length === 0) return;
  const now = nowIso();
  // Prepared once: a source can answer with thousands of records
  const statement = db()
    .insert(sourceRecords)
    .values({
      source: sql.placeholder('source'),
      external_id: sql.placeholder('external_id'),
      name: sql.placeholder('name'),
      latitude: sql.placeholder('latitude'),
      longitude: sql.placeholder('longitude'),
      country: sql.placeholder('country'),
      data_json: sql.placeholder('data_json'),
      raw_json: sql.placeholder('raw_json'),
      license: sql.placeholder('license'),
      fetched_at: now,
    })
    .onConflictDoUpdate({
      target: [sourceRecords.source, sourceRecords.external_id],
      set: {
        ...excludedExcept(sourceRecords, 'id', 'source', 'external_id'),
        raw_json: coalesce(excluded(sourceRecords.raw_json), sourceRecords.raw_json),
      },
    })
    .prepare();
  transaction(() => {
    for (const record of records) {
      const extract = raw?.(record);
      statement.run({
        source: record.source,
        external_id: record.externalId,
        name: record.name,
        latitude: record.latitude,
        longitude: record.longitude,
        country: record.country,
        data_json: JSON.stringify(record),
        raw_json: extract === undefined ? null : JSON.stringify(extract).slice(0, 20_000),
        license: record.license,
      });
    }
  });
}

export function loadRecords(keys: readonly string[]): SourceRecord[] {
  const records: SourceRecord[] = [];
  const statement = db()
    .select({ data_json: sourceRecords.data_json })
    .from(sourceRecords)
    .where(
      and(
        eq(sourceRecords.source, sql.placeholder('source')),
        eq(sourceRecords.external_id, sql.placeholder('external_id')),
      ),
    )
    .prepare();
  for (const key of keys) {
    const index = key.indexOf(':');
    const row = statement.get({ source: key.slice(0, index), external_id: key.slice(index + 1) });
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
    .select({
      record_keys_json: sourceQueries.record_keys_json,
      detail: sourceQueries.detail,
      fetched_at: sourceQueries.fetched_at,
      expires_at: sourceQueries.expires_at,
    })
    .from(sourceQueries)
    .where(eq(sourceQueries.key, key))
    .get();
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
    .insert(sourceQueries)
    .values({
      key: input.key,
      source: input.source,
      params_json: JSON.stringify(input.params),
      record_keys_json: JSON.stringify(input.records.map(recordKey)),
      detail: input.detail,
      fetched_at: now.toISOString(),
      expires_at: new Date(now.getTime() + input.ttlDays * 86_400_000).toISOString(),
    })
    .onConflictDoUpdate({
      target: sourceQueries.key,
      set: excludedExcept(sourceQueries, 'key', 'source'),
    })
    .run();
}

/** Shared by the small values (`value:`) and the geocoded areas (`geo:`) */
const kept = (query: string) =>
  db()
    .select({ result_json: geocodeCache.result_json, fetched_at: geocodeCache.fetched_at })
    .from(geocodeCache)
    .where(eq(geocodeCache.query, query))
    .get();

function keep(query: string, result_json: string | null): void {
  db()
    .insert(geocodeCache)
    .values({ query, result_json, fetched_at: nowIso() })
    .onConflictDoUpdate({ target: geocodeCache.query, set: excludedExcept(geocodeCache, 'query') })
    .run();
}

/** Small technical values kept for a long time (Overture file index, latest Foursquare release) */
export function cachedValue<T>(key: string, maxAgeMs: number): T | null {
  const row = kept(`value:${key}`);
  if (!row?.result_json || Date.now() - Date.parse(row.fetched_at) > maxAgeMs) return null;
  return JSON.parse(row.result_json) as T;
}

export function saveValue(key: string, value: unknown): void {
  keep(`value:${key}`, JSON.stringify(value));
}

const GEOCODE_MAX_AGE_MS = 90 * 86_400_000;

/** Already geocoded area (90 days); undefined if never requested, null if Nominatim found nothing */
export function cachedGeocode(query: string): ResolvedArea | null | undefined {
  const row = kept(`geo:${query}`);
  if (!row || Date.now() - Date.parse(row.fetched_at) > GEOCODE_MAX_AGE_MS) return undefined;
  return row.result_json ? (JSON.parse(row.result_json) as ResolvedArea) : null;
}

export function saveGeocode(query: string, area: ResolvedArea | null): void {
  keep(`geo:${query}`, area ? JSON.stringify(area) : null);
}

// --- Quota
// ------------------------------------------------------------------------------------------------------------

export const currentMonth = (date = new Date()) => date.toISOString().slice(0, 7);

export function quotaUsed(source: FreeSourceId, month = currentMonth()): number {
  const row = db()
    .select({ used: apiQuota.used })
    .from(apiQuota)
    .where(and(eq(apiQuota.source, source), eq(apiQuota.month, month)))
    .get();
  return row?.used ?? 0;
}

/**
 * Reserves a request in the monthly quota, BEFORE sending it: false if the cap is reached. The increment is done in a
 * single conditional SQL statement (no request can exceed the cap, even in parallel).
 */
export function reserveQuota(source: FreeSourceId, cap: number, month = currentMonth()): boolean {
  db().insert(apiQuota).values({ source, month, used: 0 }).onConflictDoNothing().run();
  const { changes } = db()
    .update(apiQuota)
    .set({ used: sql`${apiQuota.used} + 1` })
    .where(and(eq(apiQuota.source, source), eq(apiQuota.month, month), lt(apiQuota.used, cap)))
    .run();
  return Number(changes) === 1;
}
