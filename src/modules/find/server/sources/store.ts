/**
 * Notre base d'établissements et le cache des sources : fiches normalisées (source_records), réponses
 * réutilisées pendant cacheDays (source_queries), géocodage (geocode_cache) et compteur de quota (api_quota).
 */
import { createHash } from 'node:crypto';

import { db, nowIso, transaction } from '../../../../sdk/server.js';

import type { FreeSourceId, ResolvedArea } from '../../shared/types.js';
import type { SourceRecord } from './types.js';

const recordKey = (record: Pick<SourceRecord, 'source' | 'externalId'>) =>
  `${record.source}:${record.externalId}`;

/** Enregistre (ou met à jour) les fiches reçues ; raw : extrait brut de la source, gardé pour plus tard */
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

/** Réponse en cache encore valable : les fiches enregistrées, sinon null */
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

/** Petites valeurs techniques gardées longtemps (index de fichiers Overture, dernière publication Foursquare) */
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

/** Zone déjà géocodée (90 jours) ; undefined si jamais demandée, null si Nominatim n'avait rien trouvé */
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

// --- Quota ------------------------------------------------------------------------------------------------------------

export const currentMonth = (date = new Date()) => date.toISOString().slice(0, 7);

export function quotaUsed(source: FreeSourceId, month = currentMonth()): number {
  const row = db()
    .prepare('SELECT used FROM api_quota WHERE source = ? AND month = ?')
    .get(source, month) as { used: number } | undefined;
  return row?.used ?? 0;
}

/**
 * Réserve une requête dans le quota du mois, AVANT de l'envoyer : faux si le plafond est atteint. L'incrément est fait
 * dans une seule instruction SQL conditionnelle (aucune requête ne peut dépasser le plafond, même en parallèle).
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
