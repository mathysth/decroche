/**
 * Vue d'ensemble des connecteurs, pour la page « Sources » : état (branché, clé manquante, désactivé),
 * candidats trouvés par chacun dans toutes les recherches et dans les dernières, fiches gardées dans notre base,
 * quota Google et dépenses IA du mois. Lecture seule : aucun appel à une source ni à un modèle.
 *
 * Un candidat est attribué à un connecteur gratuit quand ce connecteur figure dans ses origines (origins_json). Il est
 * attribué à la recherche web IA quand il n'a aucune origine ouverte (trouvé seulement par le web) ou quand il a été
 * trouvé par le web puis rattaché à des fiches ouvertes.
 */
import {
  claudeConfigured,
  currentSettings,
  db,
  modelFor,
  providerAvailability,
  webSearchUsd,
} from '../../../../sdk/server.js';
import {
  DISCOVERY_SOURCES,
  type DiscoverySourceId,
  type SourceOverviewEntry,
  type SourceOverviewSearch,
  type SourcesOverviewResponse,
} from '../../shared/types.js';
import { GOOGLE_FREE_TIER } from './config.js';
import { sourcesAvailability, sourcesConfig } from './index.js';
import { currentMonth, quotaUsed } from './store.js';

/**
 * Candidat trouvé par la recherche web IA (voir l'en-tête) : aucune fiche ouverte, ou une note de découverte écrite par
 * la recherche web (les candidats des sources ouvertes ont une note « Données ouvertes : … », merge.ts discoveryNoteOf).
 * Même règle que l'interface (ui/components/search/attribution.ts webFound).
 */
const WEB_FOUND_SQL = `(origins_json IS NULL OR origins_json = '' OR origins_json = '[]'
  OR (discovery_note IS NOT NULL AND discovery_note NOT LIKE 'Données ouvertes%'))`;

interface CountRow {
  source: string;
  search_id: number;
  total: number;
  accepted: number;
}

/** Candidats par connecteur et par recherche (toutes les recherches) */
function countsBySearch(): CountRow[] {
  const open = db()
    .prepare(
      `SELECT json_extract(j.value, '$.source') AS source, i.search_id AS search_id,
        COUNT(DISTINCT i.id) AS total,
        COUNT(DISTINCT CASE WHEN i.status = 'accepted' THEN i.id END) AS accepted
       FROM discovery_items i, json_each(CASE WHEN json_valid(i.origins_json) THEN i.origins_json ELSE '[]' END) j
       GROUP BY 1, 2`,
    )
    .all() as unknown as CountRow[];
  const web = db()
    .prepare(
      `SELECT 'claude' AS source, search_id, COUNT(*) AS total,
        COALESCE(SUM(status = 'accepted'), 0) AS accepted
       FROM discovery_items
       WHERE ${WEB_FOUND_SQL}
       GROUP BY search_id`,
    )
    .all() as unknown as CountRow[];
  return [...open, ...web];
}

function emptyBySource(): Record<DiscoverySourceId, number> {
  return Object.fromEntries(DISCOVERY_SOURCES.map((source) => [source, 0])) as Record<
    DiscoverySourceId,
    number
  >;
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
    (
      db()
        .prepare(
          'SELECT source, COUNT(*) AS n, MAX(fetched_at) AS last FROM source_records GROUP BY source',
        )
        .all() as { source: string; n: number; last: string | null }[]
    ).map((row) => [row.source, row]),
  );
  const lastQuery = new Map(
    (
      db()
        .prepare('SELECT source, MAX(fetched_at) AS last FROM source_queries GROUP BY source')
        .all() as { source: string; last: string | null }[]
    ).map((row) => [row.source, row.last]),
  );
  const aiLast = db()
    .prepare(
      `SELECT MAX(created_at) AS last FROM claude_usage WHERE purpose IN ('recherche : découverte', 'recherche : vérification')`,
    )
    .get() as { last: string | null };

  const missingEnv: Partial<Record<DiscoverySourceId, string>> = {
    foursquare: 'FSQ_HF_TOKEN',
    google: 'GOOGLE_PLACES_API_KEY',
  };
  const sources: SourceOverviewEntry[] = DISCOVERY_SOURCES.map((source) => {
    const enabledByDefault = config.enabled[source];
    let state: SourceOverviewEntry['state'] = enabledByDefault ? 'connected' : 'disabled';
    let stateDetail: string | null = null;
    let env: string | null = null;
    if (source === 'claude') {
      // La recherche web passe par le fournisseur choisi pour la tâche ; sans clé Anthropic, Claude est injoignable
      if (search.provider === 'claude' && !claudeConfigured()) {
        state = 'missing_key';
        env = 'ANTHROPIC_API_KEY';
        stateDetail = 'ANTHROPIC_API_KEY absente du .env';
      }
    } else if (!availability[source].available) {
      const key = missingEnv[source];
      const keyMissing = key && availability[source].reason?.includes(key);
      state = keyMissing ? 'missing_key' : 'unavailable';
      env = keyMissing ? key : null;
      stateDetail = availability[source].reason;
    }
    const record = records.get(source);
    const lasts = [record?.last ?? null, lastQuery.get(source) ?? null].filter(
      (value): value is string => !!value,
    );
    return {
      source,
      state,
      stateDetail,
      missingEnv: env,
      enabledByDefault,
      candidates: totals.get(source)?.total ?? 0,
      accepted: totals.get(source)?.accepted ?? 0,
      records: source === 'claude' ? null : Number(record?.n ?? 0),
      lastUsedAt: source === 'claude' ? aiLast.last : (lasts.sort().at(-1) ?? null),
    };
  });

  const recentRows = db()
    .prepare(
      `SELECT s.id, s.prompt, s.created_at AS createdAt,
        (SELECT COUNT(*) FROM discovery_items i WHERE i.search_id = s.id) AS total
       FROM discovery_searches s ORDER BY s.id DESC LIMIT 5`,
    )
    .all() as { id: number; prompt: string; createdAt: string; total: number }[];
  const recentSearches: SourceOverviewSearch[] = recentRows.map((row) => {
    const bySource = emptyBySource();
    for (const count of counts)
      if (count.search_id === row.id && count.source in bySource)
        bySource[count.source as DiscoverySourceId] = Number(count.total);
    return { ...row, total: Number(row.total), bySource };
  });

  const ai = db()
    .prepare(
      `SELECT COALESCE(SUM(cost_usd), 0) AS costUsd, COUNT(*) AS calls,
        COALESCE(SUM(web_search_requests), 0) AS webSearches
       FROM claude_usage WHERE purpose LIKE 'recherche%' AND substr(created_at, 1, 7) = ?`,
    )
    .get(month) as { costUsd: number; calls: number; webSearches: number };
  const enriched = db()
    .prepare(
      `SELECT COALESCE(SUM(json_extract(source_stats_json, '$.googleEnriched')), 0) AS n
       FROM discovery_searches WHERE json_valid(source_stats_json)`,
    )
    .get() as { n: number };

  return {
    sources,
    recentSearches,
    ai: {
      search,
      verification,
      anthropicConfigured: claudeConfigured(),
      openaiConfigured: providers.openai,
      month,
      costUsd: Number(ai.costUsd),
      calls: Number(ai.calls),
      webSearches: Number(ai.webSearches),
      budgetUsd: currentSettings().monthlyBudgetUsd,
      webSearchUsd: { claude: webSearchUsd('claude'), openai: webSearchUsd('openai') },
    },
    google: {
      month,
      used: quotaUsed('google'),
      cap: config.google.monthlyCap,
      freeTier: GOOGLE_FREE_TIER,
      enriched: Number(enriched.n),
    },
    cacheDays: config.cacheDays,
    maxAreaDegrees: config.maxAreaDegrees,
  };
}
