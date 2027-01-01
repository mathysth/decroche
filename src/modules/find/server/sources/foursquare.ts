/**
 * Foursquare OS Places (Apache 2.0). The old public S3 bucket is replaced by an Iceberg catalog (account and token on
 * places.foursquare.com); the Hugging Face copy is “gated”: you need a free Hugging Face account, must accept the terms
 * on https://huggingface.co/datasets/foursquare/fsq-os-places and then create a read token, to put in FSQ_HF_TOKEN.
 * Without a token, the source stays disabled.
 *
 * The Parquet files (100 per release, ≈ 11 GB) are not split by area: DuckDB reads their bbox statistics to download
 * only the useful row groups. If the files are not sorted by location, the first read of an area can be long (maximum
 * delay: 10 minutes); the response is then reused (cache).
 * https://docs.foursquare.com/data-products/docs/access-fsq-os-places
 */
import { FetchError, fetchJson } from '../../../../sdk/server.js';
import { env } from '../env.js';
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

const DATASET = 'foursquare/fsq-os-places';
export const FSQ_LICENSE = 'Apache 2.0, Foursquare OS Places';

/** Latest release (folder release/dt=YYYY-MM-DD), listed by the public Hugging Face API (kept 24 h) */
export async function latestFsqRelease(): Promise<string> {
  const cached = cachedValue<string>('fsq-release', 24 * 3_600_000);
  if (cached) return cached;
  const entries = await fetchJson<{ path: string; type: string }[]>(
    `https://huggingface.co/api/datasets/${DATASET}/tree/main/release`,
  );
  const latest = entries
    .map((entry) => /dt=(\d{4}-\d{2}-\d{2})$/.exec(entry.path)?.[1])
    .filter((value): value is string => !!value)
    .sort()
    .at(-1);
  if (!latest) throw new FetchError('Foursquare : publication introuvable sur Hugging Face');
  saveValue('fsq-release', latest);
  return latest;
}

/** DuckDB query; pure, tested in foursquare.spec.ts */
export function fsqSql(input: {
  release: string;
  bbox: readonly [number, number, number, number];
  categories: readonly string[];
  /** Searched in the name, for types with no category */
  words?: readonly string[];
}): string {
  const [west, south, east, north] = input.bbox;
  const pattern = input.categories
    .map((category) => category.toLowerCase().replace(/[^\p{L}0-9 &'’-]/gu, ''))
    .filter(Boolean)
    .join('|');
  const stems = stemsOf(input.words ?? []);
  const kinds = [
    ...(pattern
      ? [`regexp_matches(lower(array_to_string(fsq_category_labels, '|')), ${sqlString(pattern)})`]
      : []),
    ...(stems.length
      ? [`regexp_matches(strip_accents(lower(name)), ${sqlString(stems.join('|'))})`]
      : []),
  ];
  return `SELECT fsq_place_id, name, latitude, longitude, address, locality, postcode, country, tel, website, email,
    date_closed, to_json(fsq_category_labels) AS labels
  FROM read_parquet(${sqlString(`hf://datasets/${DATASET}/release/dt=${input.release}/places/parquet/*.parquet`)})
  WHERE bbox.xmin BETWEEN ${sqlNumber(west)} AND ${sqlNumber(east)}
    AND bbox.ymin BETWEEN ${sqlNumber(south)} AND ${sqlNumber(north)}
    AND date_closed IS NULL
    AND ${kinds.length > 1 ? `(${kinds.join(' OR ')})` : (kinds[0] ?? 'false')}`;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** DuckDB rows → records; pure, tested in foursquare.spec.ts */
export function fsqRecords(
  rows: readonly Record<string, unknown>[],
  kindOf: (labels: string[], name: string) => EntityKind | null,
): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (const row of rows) {
    const id = text(row.fsq_place_id);
    const name = text(row.name);
    if (!id || !name) continue;
    let labels: string[] = [];
    try {
      labels = typeof row.labels === 'string' ? (JSON.parse(row.labels) as string[]) : [];
    } catch {
      labels = [];
    }
    const postcode = text(row.postcode);
    const city = text(row.locality);
    const latitude = typeof row.latitude === 'number' ? row.latitude : Number(row.latitude);
    const longitude = typeof row.longitude === 'number' ? row.longitude : Number(row.longitude);
    records.push({
      source: 'foursquare',
      externalId: id,
      name,
      entityType: kindOf(labels, name),
      category: labels[0] ?? null,
      website: text(row.website),
      phone: text(row.tel),
      email: text(row.email),
      address:
        [text(row.address), [postcode, city].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', ') || null,
      postcode,
      city,
      country: text(row.country)?.toUpperCase() ?? null,
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
      siret: null,
      closed: row.date_closed !== null && row.date_closed !== undefined,
      confidence: null,
      url: `https://foursquare.com/v/${encodeURIComponent(id)}`,
      license: FSQ_LICENSE,
    });
  }
  return records;
}

/** Hugging Face token (hf_… format), never logged */
export function fsqToken(): string | null {
  const token = env.fsqHfToken;
  return token && /^hf_[A-Za-z0-9]{10,}$/.test(token) ? token : null;
}

const wordsOf = (query: SourceQuery) => wordsWithout(query.config.foursquare.categories, query);

async function fetchFoursquare(query: SourceQuery): Promise<SourceResult> {
  const token = fsqToken();
  if (!token) throw new SourceSkipped('Il manque ta clé Hugging Face');
  const { area, kinds } = query;
  const terms = query.config.foursquare.categories;
  const categories = termsFor(terms, kinds);
  const words = wordsOf(query);
  if (categories.length === 0 && stemsOf(allWords(words)).length === 0)
    throw new SourceSkipped('Aucune catégorie Foursquare configurée.');
  const release = await latestFsqRelease();
  const rows = await duckdbRows(
    fsqSql({ release, bbox: area.bbox, categories, words: allWords(words) }),
    {
      timeoutMs: 600_000,
      setup: [`CREATE OR REPLACE SECRET fsq_hf (TYPE huggingface, TOKEN ${sqlString(token)})`],
    },
  );
  const records = fsqRecords(
    rows,
    (labels, name) =>
      kindMatching(terms, kinds, (part) =>
        labels.some((label) => label.toLowerCase().includes(part.toLowerCase())),
      ) ?? kindNamed(words, kinds, name),
  );
  return { records, detail: `publication ${release}` };
}

export const foursquareSource: SourceDefinition = {
  id: 'foursquare',
  name: 'Foursquare',
  type: 'builtin',
  enabledByDefault: false,
  needsSmallArea: true,
  fetch: fetchFoursquare,
  availability: async () => {
    if (!fsqToken()) return unavailable('Il manque ta clé Hugging Face', 'FSQ_HF_TOKEN');
    const duck = await duckdbAvailable();
    return duck.ok ? OK : unavailable(duck.reason);
  },
  rank: { name: 40, website: 40, phone: 40, email: 40, address: 50, location: 40 },
  cacheParams: (query) => ({
    bbox: roundedBox(query),
    kinds: query.kinds,
    foursquare: query.config.foursquare,
    ...wordParams(wordsOf(query)),
  }),
};
