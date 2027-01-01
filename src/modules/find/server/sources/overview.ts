/**
 * Overview of the connectors, for the “Sources” page: status (connected, missing key, disabled), candidates found by
 * each across all searches and in the latest ones, records kept in our database, Google quota and AI spend for the
 * month. Read only: no call to a source or a model.
 *
 * A candidate is attributed to a free connector when that connector is among its origins (origins_json). It is
 * attributed to AI web search when it has no open origin (found only by the web) or when it was found by the web and
 * then attached to open records.
 */
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  max,
  notLike,
  or,
  sql,
} from 'drizzle-orm';

import { claudeUsage, countIf, jsonValue, total } from '../../../../sdk/database.js';
import {
  claudeConfigured,
  currentSettings,
  db,
  modelFor,
  providerAvailability,
  webSearchUsd,
} from '../../../../sdk/server.js';
import {
  type DiscoverySourceId,
  type SourceOverviewEntry,
  type SourceOverviewSearch,
  type SourcesOverviewResponse,
} from '../../shared/types.js';
import { discoveryItems, discoverySearches, sourceQueries, sourceRecords } from '../schema.js';
import { GOOGLE_FREE_TIER } from './config.js';
import { allSources, OK, sourceInfo } from './registry.js';
import { sourcesAvailability, sourcesConfig } from './index.js';
import { currentMonth, quotaUsed } from './store.js';

/**
 * Candidate found by AI web search (see the header): no open record, or a discovery note written by web search
 * (candidates from open sources have a “Open data: …” note, merge.ts discoveryNoteOf). Same rule as the
 * interface (ui/components/search/attribution.ts webFound).
 */
const webFound = or(
  isNull(discoveryItems.origins_json),
  inArray(discoveryItems.origins_json, ['', '[]']),
  and(
    isNotNull(discoveryItems.discovery_note),
    notLike(discoveryItems.discovery_note, 'Open data%'),
  ),
);

interface CountRow {
  source: string;
  search_id: number;
  total: number;
  accepted: number;
}

/** Candidates per connector and per search (all searches) */
function countsBySearch(): CountRow[] {
  const { id, search_id, status, origins_json } = discoveryItems;
  // One line per origin of each candidate
  const origins = sql`json_each(CASE WHEN json_valid(${origins_json}) THEN ${origins_json} ELSE '[]' END) AS origin`;
  const source = jsonValue<string>(sql`origin.value`, '$.source').as('source');
  const open = db()
    .select({
      source,
      search_id,
      total: countDistinct(id),
      accepted: countDistinct(sql`CASE WHEN ${status} = 'accepted' THEN ${id} END`),
    })
    .from(discoveryItems)
    .crossJoin(origins)
    .groupBy(source, search_id)
    .all();
  const web = db()
    .select({ search_id, total: count(), accepted: countIf(eq(status, 'accepted')) })
    .from(discoveryItems)
    .where(webFound)
    .groupBy(search_id)
    .all()
    .map((row) => ({ source: 'claude', ...row }));
  return [...open, ...web];
}

export async function sourcesOverview(): Promise<SourcesOverviewResponse> {
  const { config } = sourcesConfig();
  const availability = await sourcesAvailability();
  const providers = providerAvailability();
  const search = modelFor('discoverySearch');
  const verification = modelFor('verification');
  const month = currentMonth();

  const counts = countsBySearch();
  const totals = new Map<string, { total: number; accepted: number }>();
  for (const row of counts) {
    const entry = totals.get(row.source) ?? { total: 0, accepted: 0 };
    entry.total += Number(row.total);
    entry.accepted += Number(row.accepted);
    totals.set(row.source, entry);
  }

  const records = new Map(
    db()
      .select({
        source: sourceRecords.source,
        n: count(),
        last: max(sourceRecords.fetched_at),
      })
      .from(sourceRecords)
      .groupBy(sourceRecords.source)
      .all()
      .map((row) => [row.source, row]),
  );
  const lastQuery = new Map(
    db()
      .select({ source: sourceQueries.source, last: max(sourceQueries.fetched_at) })
      .from(sourceQueries)
      .groupBy(sourceQueries.source)
      .all()
      .map((row) => [row.source, row.last]),
  );
  const aiLast = db()
    .select({ last: max(claudeUsage.created_at) })
    .from(claudeUsage)
    .where(inArray(claudeUsage.purpose, ['search: discovery', 'search: verification']))
    .get();

  const known = allSources();
  const sources: SourceOverviewEntry[] = known.map((definition) => {
    const source = definition.id;
    const enabledByDefault = config.enabled[source] ?? definition.enabledByDefault;
    const { available, reason, missingKey = null } = availability[source] ?? OK;
    let state: SourceOverviewEntry['state'] = enabledByDefault ? 'connected' : 'disabled';
    let stateDetail: string | null = null;
    let env: string | null = null;
    if (source === 'claude') {
      // Web search goes through the provider chosen for the task; without an Anthropic key, Claude is unreachable
      if (search.provider === 'claude' && !claudeConfigured()) {
        state = 'missing_key';
        env = 'ANTHROPIC_API_KEY';
        stateDetail = 'Your Claude key is missing';
      }
    } else if (!available) {
      state = missingKey ? 'missing_key' : 'unavailable';
      env = missingKey;
      stateDetail = reason;
    }
    const record = records.get(source);
    const lasts = [record?.last ?? null, lastQuery.get(source) ?? null].filter(
      (value): value is string => !!value,
    );
    const { name, type, finds } = sourceInfo(definition);
    return {
      source,
      name,
      type,
      finds,
      state,
      stateDetail,
      missingEnv: env,
      enabledByDefault,
      candidates: totals.get(source)?.total ?? 0,
      accepted: totals.get(source)?.accepted ?? 0,
      records: source === 'claude' ? null : Number(record?.n ?? 0),
      lastUsedAt: source === 'claude' ? (aiLast?.last ?? null) : (lasts.sort().at(-1) ?? null),
    };
  });

  const recentRows = db()
    .select({
      id: discoverySearches.id,
      prompt: discoverySearches.prompt,
      createdAt: discoverySearches.created_at,
      total: db()
        .select({ n: count().as('n') })
        .from(discoveryItems)
        .where(eq(discoveryItems.search_id, discoverySearches.id))
        .as('total'),
    })
    .from(discoverySearches)
    .orderBy(desc(discoverySearches.id))
    .limit(5)
    .all();
  const recentSearches: SourceOverviewSearch[] = recentRows.map((row) => {
    const bySource: Record<DiscoverySourceId, number> = Object.fromEntries(
      known.map(({ id }) => [id, 0]),
    );
    for (const count of counts)
      if (count.search_id === row.id && count.source in bySource)
        bySource[count.source] = Number(count.total);
    return { ...row, total: Number(row.total), bySource };
  });

  const ai = db()
    .select({
      costUsd: total(claudeUsage.cost_usd),
      calls: count(),
      webSearches: total(claudeUsage.web_search_requests),
    })
    .from(claudeUsage)
    .where(
      and(
        like(claudeUsage.purpose, 'search:%'),
        eq(sql`substr(${claudeUsage.created_at}, 1, 7)`, month),
      ),
    )
    .get();
  const enriched = db()
    .select({ n: total(jsonValue(discoverySearches.source_stats_json, '$.googleEnriched')) })
    .from(discoverySearches)
    .where(sql`json_valid(${discoverySearches.source_stats_json})`)
    .get();

  return {
    sources,
    recentSearches,
    ai: {
      search,
      verification,
      anthropicConfigured: claudeConfigured(),
      openaiConfigured: providers.openai,
      month,
      costUsd: ai?.costUsd ?? 0,
      calls: ai?.calls ?? 0,
      webSearches: ai?.webSearches ?? 0,
      budgetUsd: currentSettings().monthlyBudgetUsd,
      webSearchUsd: { claude: webSearchUsd('claude'), openai: webSearchUsd('openai') },
    },
    google: {
      month,
      used: quotaUsed('google'),
      cap: config.google.monthlyCap,
      freeTier: GOOGLE_FREE_TIER,
      enriched: enriched?.n ?? 0,
    },
    cacheDays: config.cacheDays,
    maxAreaDegrees: config.maxAreaDegrees,
  };
}
