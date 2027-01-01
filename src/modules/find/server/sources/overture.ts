/**
 * Overture Maps Places (free, worldwide): public GeoParquet files on S3, read with DuckDB through HTTP ranges. The
 * latest release and the files of each partition (with their bounding box) come from the STAC catalog
 * (https://stac.overturemaps.org/catalog.json, `latest` field): nothing is hardcoded. Only the files that overlap the
 * area are read, filtered on bbox and taxonomy.primary (the `categories` column was removed in September 2026).
 * Licenses: CDLA Permissive 2.0 or Apache 2.0 depending on the source, kept for each record.
 * https://docs.overturemaps.org/guides/places/  https://docs.overturemaps.org/attribution/
 */
import { FetchError, fetchJson } from '../../../../sdk/server.js';
import { bboxIntersects } from './area-logic.js';
import { duckdbAvailable, duckdbRows, sqlNumber, sqlString } from './duckdb.js';
import { allWords, kindNamed, stemsOf, wordParams, wordsWithout } from './names.js';
import { OK, roundedBox, type SourceDefinition, unavailable } from './registry.js';
import { cachedValue, saveValue } from './store.js';
import {
  SourceSkipped,
  type EntityKind,
  type SourceQuery,
  type SourceRecord,
  type SourceResult,
} from './types.js';
import { kindMatching, termsFor } from './config.js';

const STAC_ROOT = 'https://stac.overturemaps.org/catalog.json';

interface StacLink {
  rel: string;
  href: string;
}

export interface OverturePartition {
  bbox: [number, number, number, number];
  href: string;
}

export interface OvertureIndex {
  release: string;
  partitions: OverturePartition[];
}

/** Latest release and files of the places/place collection (kept 24 h) */
export async function overtureIndex(): Promise<OvertureIndex> {
  const cached = cachedValue<OvertureIndex>('overture-index', 24 * 3_600_000);
  if (cached) return cached;
  const root = await fetchJson<{ latest?: string; links?: StacLink[] }>(STAC_ROOT);
  const release =
    root.latest ??
    (root.links ?? [])
      .filter((link) => link.rel === 'child')
      .map((link) => /(\d{4}-\d{2}-\d{2}\.\d+)/.exec(link.href)?.[1])
      .filter((value): value is string => !!value)
      .sort()
      .at(-1);
  if (!release) throw new FetchError('Catalogue Overture : dernière publication introuvable');
  const base = `https://stac.overturemaps.org/${release}/places/place`;
  const collection = await fetchJson<{ links?: StacLink[] }>(`${base}/collection.json`);
  const itemUrls = (collection.links ?? [])
    .filter((link) => link.rel === 'item')
    .map((link) => new URL(link.href, `${base}/collection.json`).toString());
  const partitions: OverturePartition[] = [];
  for (const url of itemUrls) {
    const item = await fetchJson<{
      bbox?: number[];
      assets?: Record<string, { href?: string }>;
    }>(url);
    const href = item.assets?.aws?.href;
    if (item.bbox?.length === 4 && href?.startsWith('https://'))
      partitions.push({ bbox: item.bbox as [number, number, number, number], href });
  }
  if (partitions.length === 0) throw new FetchError('Catalogue Overture : aucun fichier de lieux');
  const index = { release, partitions };
  saveValue('overture-index', index);
  return index;
}

/** DuckDB query on the area's files; pure, tested in overture.spec.ts */
export function overtureSql(input: {
  files: readonly string[];
  bbox: readonly [number, number, number, number];
  categories: readonly string[];
  minConfidence: number;
  /** Searched in the name, for types with no category */
  words?: readonly string[];
}): string {
  const [west, south, east, north] = input.bbox;
  const categories = input.categories.filter((category) => /^[a-z0-9_]+$/.test(category));
  const stems = stemsOf(input.words ?? []);
  const kinds = [
    ...(categories.length ? [`taxonomy.primary IN (${categories.map(sqlString).join(', ')})`] : []),
    ...(stems.length
      ? [`regexp_matches(strip_accents(lower(names.primary)), ${sqlString(stems.join('|'))})`]
      : []),
  ];
  return `SELECT id, names.primary AS name, taxonomy.primary AS category, confidence, operating_status,
    to_json(websites) AS websites, to_json(phones) AS phones, to_json(emails) AS emails,
    to_json(addresses) AS addresses, to_json(sources) AS sources, bbox.xmin AS longitude, bbox.ymin AS latitude
  FROM read_parquet([${input.files.map(sqlString).join(', ')}])
  WHERE bbox.xmin BETWEEN ${sqlNumber(west)} AND ${sqlNumber(east)}
    AND bbox.ymin BETWEEN ${sqlNumber(south)} AND ${sqlNumber(north)}
    AND ${kinds.length > 1 ? `(${kinds.join(' OR ')})` : (kinds[0] ?? 'false')}
    AND coalesce(confidence, 0) >= ${sqlNumber(input.minConfidence)}`;
}

const parseList = <T>(value: unknown): T[] => {
  if (Array.isArray(value)) return value as T[];
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
};

interface OvertureAddress {
  freeform?: string | null;
  locality?: string | null;
  postcode?: string | null;
  country?: string | null;
}

interface OvertureSource {
  dataset?: string | null;
  license?: string | null;
}

/** DuckDB rows → records; pure, tested in overture.spec.ts */
export function overtureRecords(
  rows: readonly Record<string, unknown>[],
  kindOf: (category: string, name: string) => EntityKind | null,
  release: string,
): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (const row of rows) {
    const id = typeof row.id === 'string' ? row.id : null;
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!id || !name) continue;
    const category = typeof row.category === 'string' ? row.category : '';
    const address = parseList<OvertureAddress>(row.addresses)[0] ?? {};
    const sources = parseList<OvertureSource>(row.sources);
    const licenses = [
      ...new Set(
        sources.map((source) => source.license).filter((value): value is string => !!value),
      ),
    ];
    const datasets = [
      ...new Set(
        sources
          .map((source) => source.dataset)
          .filter((value): value is string => !!value && value !== 'Overture'),
      ),
    ];
    const latitude = typeof row.latitude === 'number' ? row.latitude : null;
    const longitude = typeof row.longitude === 'number' ? row.longitude : null;
    records.push({
      source: 'overture',
      externalId: id,
      name,
      entityType: kindOf(category, name),
      category: category || null,
      website: parseList<string>(row.websites)[0] ?? null,
      phone: parseList<string>(row.phones)[0] ?? null,
      email: parseList<string>(row.emails)[0] ?? null,
      address:
        [address.freeform, [address.postcode, address.locality].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', ') || null,
      postcode: address.postcode ?? null,
      city: address.locality ?? null,
      country: address.country?.toUpperCase() ?? null,
      latitude,
      longitude,
      siret: null,
      closed: row.operating_status === 'permanently_closed',
      confidence: typeof row.confidence === 'number' ? row.confidence : null,
      url: null,
      license: `Overture Maps ${release} : ${licenses.join(', ') || 'CDLA-Permissive-2.0'}${
        datasets.length ? ` (${datasets.join(', ')})` : ''
      }`,
    });
  }
  return records;
}

const wordsOf = (query: SourceQuery) => wordsWithout(query.config.overture.categories, query);

async function fetchOverture(query: SourceQuery): Promise<SourceResult> {
  const { area, kinds, config } = query;
  const terms = config.overture.categories;
  const categories = termsFor(terms, kinds);
  const words = wordsOf(query);
  if (categories.length === 0 && stemsOf(allWords(words)).length === 0)
    throw new SourceSkipped('Aucune catégorie Overture configurée.');
  const index = await overtureIndex();
  const files = index.partitions
    .filter((partition) => bboxIntersects(partition.bbox, area.bbox))
    .map((partition) => partition.href);
  if (files.length === 0)
    return { records: [], detail: `publication ${index.release}, aucun fichier` };
  const rows = await duckdbRows(
    overtureSql({
      files,
      bbox: area.bbox,
      categories,
      minConfidence: config.overture.minConfidence,
      words: allWords(words),
    }),
    { timeoutMs: 180_000 },
  );
  const records = overtureRecords(
    rows,
    (category, name) =>
      kindMatching(terms, kinds, (term) => term === category) ?? kindNamed(words, kinds, name),
    index.release,
  );
  return {
    records,
    detail: `publication ${index.release}, ${files.length} fichier${files.length > 1 ? 's' : ''} lu${
      files.length > 1 ? 's' : ''
    }`,
  };
}

export const overtureSource: SourceDefinition = {
  id: 'overture',
  name: 'Overture',
  type: 'builtin',
  enabledByDefault: true,
  needsSmallArea: true,
  fetch: fetchOverture,
  availability: async () => {
    const duck = await duckdbAvailable();
    return duck.ok ? OK : unavailable(duck.reason);
  },
  rank: { name: 30, website: 30, phone: 30, email: 30, address: 40, location: 30 },
  cacheParams: (query) => ({
    bbox: roundedBox(query),
    kinds: query.kinds,
    overture: query.config.overture,
    ...wordParams(wordsOf(query)),
  }),
};
