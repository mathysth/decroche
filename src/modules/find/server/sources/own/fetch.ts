/** Querying an added source: page after page, under fixed caps, never rushing it. */
import {
  FetchError,
  fetchPublicJson,
  HttpError,
  throttled,
  withRetry,
} from '../../../../../sdk/server.js';
import {
  MAX_PAGE_SIZE,
  MAX_PAGES,
  type OwnSourceConfig,
  type OwnSourceTest,
  variablesIn,
} from '../../../shared/own-sources.js';
import type { ResolvedArea } from '../../../shared/types.js';
import { distanceMeters } from '../area-logic.js';
import type { SourceQuery, SourceRecord, SourceResult } from '../types.js';
import { analyze } from './analyze.js';
import { buildRequest, type RequestConfig, type Values, withoutKey } from './request.js';
import { readMapping, toRecord, valueAt } from './values.js';

const MAX_RECORDS = 1_000;
const MAX_TOTAL_MS = 60_000;
const PAUSE_MS = 300;

type Area = Pick<ResolvedArea, 'bbox' | 'label' | 'countryCode'>;

/** The middle of the area, and enough to cover all of it from there */
export function circleOf({ bbox: [west, south, east, north] }: Pick<ResolvedArea, 'bbox'>) {
  const latitude = (south + north) / 2;
  const longitude = (west + east) / 2;
  const radius = distanceMeters({ latitude, longitude }, { latitude: north, longitude: east });
  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    radius: Math.max(500, Math.ceil(radius)),
  };
}
export const cityOf = ({ label }: Pick<ResolvedArea, 'label'>): string =>
  label.split(',')[0]!.trim();

export function valuesFor(
  config: Pick<OwnSourceConfig, 'firstPage' | 'pageSize'>,
  area: Area,
  query: string,
  page = 0,
): Values {
  const { latitude, longitude, radius } = circleOf(area);
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, config.pageSize));
  return {
    query,
    city: cityOf(area),
    country: area.countryCode ?? '',
    lat: String(latitude),
    lng: String(longitude),
    radius: String(radius),
    radius_km: String(Math.ceil(radius / 100) / 10),
    limit: String(size),
    page: String(config.firstPage + page),
    offset: String(page * size),
  };
}

async function ask(config: RequestConfig, values: Values, key: string | null): Promise<unknown> {
  const { url, request } = buildRequest(config, values, key);
  try {
    const answer = await withRetry(() =>
      throttled(`own ${new URL(url).host}`, PAUSE_MS, () => fetchPublicJson(url, request)),
    );
    return withoutKey(answer, key);
  } catch (error) {
    if (error instanceof HttpError && (error.status === 401 || error.status === 403))
      throw new FetchError(
        key
          ? `Elle refuse ta clé (HTTP ${error.status}).`
          : `Elle refuse la demande (HTTP ${error.status}). Il faut peut-être une clé.`,
      );
    if (error instanceof HttpError) throw new FetchError(error.message);
    // A response built to trap us: endless levels
    if (error instanceof RangeError) throw new FetchError('Sa réponse est illisible.');
    throw error;
  }
}

const written = (config: RequestConfig): Set<string> =>
  new Set(variablesIn(config.url + (config.method === 'POST' ? config.body : '')));

/** One call, to see what the response contains */
export async function testOwn(
  config: RequestConfig & Pick<OwnSourceConfig, 'firstPage' | 'pageSize'>,
  key: string | null,
  area: Area,
  query: string,
): Promise<OwnSourceTest> {
  return { lists: analyze(await ask(config, valuesFor(config, area, query), key)) };
}

/** What changes the response, without the key: `revision` changes on every edit of the source */
export function ownCacheParams(config: OwnSourceConfig, revision: string, query: SourceQuery) {
  const used = written(config);
  return {
    revision,
    asked: asksOf(used, query).map(({ text }) =>
      Object.fromEntries(
        Object.entries(valuesFor(config, query.area, text)).filter(([name]) => used.has(name)),
      ),
    ),
    kinds: query.kinds,
  };
}
/** Without {query}, everything is in a single response */
const asksOf = (used: ReadonlySet<string>, { queries, kinds }: SourceQuery) =>
  used.has('query') ? queries : [{ text: '', kind: kinds.length === 1 ? kinds[0]! : null }];

export async function fetchOwn(
  source: { id: string; name: string; config: OwnSourceConfig; key: string | null },
  query: SourceQuery,
): Promise<SourceResult> {
  const { config, key } = source;
  const used = written(config);
  const paged = used.has('page') || used.has('offset');
  const pages = paged ? Math.min(MAX_PAGES, Math.max(1, config.maxPages)) : 1;
  const deadline = Date.now() + MAX_TOTAL_MS;
  const records = new Map<string, SourceRecord>();
  let requests = 0;
  let stopped: string | null = null;

  search: for (const { text, kind } of asksOf(used, query))
    for (let page = 0; page < pages; page += 1) {
      if (records.size >= MAX_RECORDS || Date.now() > deadline) {
        stopped = 'il y en avait plus';
        break search;
      }
      let answer: unknown;
      try {
        answer = await ask(config, valuesFor(config, query.area, text, page), key);
      } catch (error) {
        // The first page says whether it works; further on, we keep what we already have
        if (requests === 0) throw error;
        stopped = 'arrêtée avant la fin';
        break search;
      }
      requests += 1;
      const list = valueAt(answer, config.listPath);
      const items = Array.isArray(list) ? list : typeof list === 'object' && list ? [list] : null;
      if (!items) {
        // Some services drop the list when it is empty
        if (page > 0 || records.size > 0 || list === null) break;
        throw new FetchError('Sa réponse a changé : refais l’essai dans ses réglages.');
      }
      const before = records.size;
      for (const item of items.slice(0, MAX_RECORDS)) {
        const record = toRecord(readMapping(item, config.mapping), {
          source: source.id,
          name: source.name,
          kind,
          country: query.area.countryCode,
        });
        if (record && !records.has(record.externalId) && records.size < MAX_RECORDS)
          records.set(record.externalId, record);
      }
      const short = used.has('limit') && items.length < config.pageSize;
      // Nothing new: the requested page does not exist, or the service ignores the number
      if (items.length === 0 || short || records.size === before) break;
    }
  return {
    records: [...records.values()],
    detail: `${requests} demande${requests > 1 ? 's' : ''}${stopped ? `, ${stopped}` : ''}`,
  };
}
