/**
 * Sources de données gratuites d'une recherche.
 *
 * 1. fillPool : la zone du plan est géocodée (Nominatim), chaque source cochée est interrogée (ou sa réponse réutilisée
 *    depuis le cache), les fiches sont enregistrées dans notre base (source_records), fusionnées en candidats, comparées
 *    aux candidats de toutes les recherches et aux prospects (SIRET, site, téléphone, nom + ville), pré-filtrées
 *    (fermé, hors zone, hors type…) puis rangées dans la réserve de la recherche (discovery_pool) avec un score.
 * 2. insertFromPool : à chaque tour, les meilleurs candidats de la réserve deviennent des candidats de la recherche
 *    (enrichis par Google dans son quota gratuit si la source est cochée), avant d'appeler la recherche web de Claude
 *    pour compléter. La vérification et la qualification par Claude ne changent pas.
 */
import {
  db,
  describeRule,
  dncRules,
  FOLLOWED_BY_TEAM,
  identifiersOf,
  matchDoNotContact,
  nowIso,
  siteKey,
  transaction,
} from '../../../../sdk/server.js';
import {
  type OpenDataSummary,
  type DiscoveryPlan,
  type DiscoverySourceId,
  type FreeSourceId,
  type ResolvedArea,
  type SearchSourceStats,
  type SearchSourcesResponse,
  type SearchSourcesSelection,
  type SourceAvailability,
  type SourceRunStat,
  type SourcesConfig,
  type SourcesSettingsResponse,
} from '../../shared/types.js';
import { duplicateVisibility } from '../search/access.js';
import { areaSpanDegrees } from './area-logic.js';
import { AreaError, resolveArea } from './area.js';
import {
  defaultSourcesConfig,
  effectiveSourcesConfig,
  GOOGLE_FREE_TIER,
  placeKinds,
  resolveSourcesConfig,
  SOURCES_SETTING_KEY,
} from './config.js';
import { duckdbAvailable } from './duckdb.js';
import { fetchFoursquare, fsqToken } from './foursquare.js';
import { googleAvailable, googleLookup } from './google.js';
import { identityKeys, leadKeys, resolveSelection, unionOrigins } from './logic.js';
import {
  absorb,
  candidateScore,
  discoveryNoteOf,
  mergedKeys,
  mergeGroup,
  mergeRecords,
  prefilterReason,
  type MergedCandidate,
} from './merge.js';
import { fetchOsm } from './osm.js';
import { fetchOverture } from './overture.js';
import {
  insertPoolEntry,
  itemSourceRows,
  leadIdentityRows,
  poolEntries,
  saveSelection,
  saveStats,
  setItemSourceFields,
  storedSelection,
  storedStats,
  updatePoolEntry,
  type ItemSourceRow,
} from './search-store.js';
import { fetchSirene } from './sirene.js';
import { cachedQuery, currentMonth, queryKey, quotaUsed, saveQuery, saveRecords } from './store.js';
import {
  kindsOf,
  SourceSkipped,
  type EntityKind,
  type SourceQuery,
  type SourceRecord,
  type SourceResult,
} from './types.js';

// --- Réglages -----------------------------------------------------------------------------------------------------------

export function sourcesConfig(): { config: SourcesConfig; stored: boolean } {
  const row = db().prepare('SELECT value FROM settings WHERE key = ?').get(SOURCES_SETTING_KEY) as
    { value: string } | undefined;
  return resolveSourcesConfig(row?.value);
}

/** Enregistre la configuration (déjà validée) ; null revient aux valeurs par défaut */
export function saveSourcesConfig(value: SourcesConfig | null): void {
  if (value === null) db().prepare('DELETE FROM settings WHERE key = ?').run(SOURCES_SETTING_KEY);
  else
    db()
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      )
      .run(SOURCES_SETTING_KEY, JSON.stringify(value), nowIso());
}

export async function sourcesAvailability(): Promise<
  Record<DiscoverySourceId, SourceAvailability>
> {
  const duck = await duckdbAvailable();
  const ok: SourceAvailability = { available: true, reason: null };
  return {
    claude: ok,
    sirene: ok,
    osm: ok,
    overture: duck.ok ? ok : { available: false, reason: duck.reason },
    foursquare: !fsqToken()
      ? { available: false, reason: 'Il manque ta clé Hugging Face', missingKey: 'FSQ_HF_TOKEN' }
      : duck.ok
        ? ok
        : { available: false, reason: duck.reason },
    google: googleAvailable()
      ? ok
      : {
          available: false,
          reason: 'Il manque ta clé Google',
          missingKey: 'GOOGLE_PLACES_API_KEY',
        },
  };
}

export async function sourcesSettingsResponse(): Promise<SourcesSettingsResponse> {
  const { config, stored } = sourcesConfig();
  return {
    config,
    defaults: defaultSourcesConfig(),
    stored,
    placeKinds: [...placeKinds()],
    status: {
      availability: await sourcesAvailability(),
      googleUsage: {
        month: currentMonth(),
        used: quotaUsed('google'),
        cap: config.google.monthlyCap,
        freeTier: GOOGLE_FREE_TIER,
      },
    },
  };
}

// --- Sources d'une recherche ------------------------------------------------------------------------------------------

export function searchSelection(searchId: number): SearchSourcesSelection {
  return resolveSelection(storedSelection(searchId), sourcesConfig().config);
}

export function setSearchSelection(searchId: number, selection: SearchSourcesSelection): void {
  saveSelection(searchId, resolveSelection(selection, sourcesConfig().config));
}

export async function searchSourcesResponse(searchId: number): Promise<SearchSourcesResponse> {
  return {
    selection: searchSelection(searchId),
    stats: storedStats(searchId),
    availability: await sourcesAvailability(),
  };
}

/** Géocode la zone de la recherche (zone choisie ou zone du plan) et la garde dans ses statistiques */
export async function resolveSearchArea(
  searchId: number,
  plan: Pick<DiscoveryPlan, 'geography' | 'countries'>,
): Promise<SearchSourceStats> {
  const selection = searchSelection(searchId);
  const stats = storedStats(searchId);
  try {
    stats.area = await resolveArea(selection.areaQuery ?? plan.geography, plan.countries);
    stats.areaError = null;
  } catch (error) {
    stats.area = null;
    stats.areaError = error instanceof Error ? error.message : String(error);
  }
  saveStats(searchId, stats);
  return storedStats(searchId);
}

/** Sources gratuites qui trouvent des candidats (Google enrichit seulement) */
const FINDERS: Record<
  Exclude<FreeSourceId, 'google'>,
  { fetch: (query: SourceQuery) => Promise<SourceResult>; needsSmallArea: boolean }
> = {
  sirene: { fetch: fetchSirene, needsSmallArea: false },
  osm: { fetch: fetchOsm, needsSmallArea: true },
  overture: { fetch: fetchOverture, needsSmallArea: true },
  foursquare: { fetch: fetchFoursquare, needsSmallArea: true },
};

/** Paramètres qui changent la réponse d'une source (clé du cache) */
function cacheParams(
  source: FreeSourceId,
  area: ResolvedArea,
  kinds: EntityKind[],
  config: SourcesConfig,
) {
  const bbox = area.bbox.map((value) => Number(value.toFixed(4)));
  switch (source) {
    case 'sirene':
      return {
        departements: area.departements,
        bbox,
        kinds,
        naf: config.sirene.naf,
        pages: config.sirene.maxPagesPerQuery,
      };
    case 'osm':
      return { bbox, kinds, osm: config.osm };
    case 'overture':
      return { bbox, kinds, overture: config.overture };
    case 'foursquare':
      return { bbox, kinds, foursquare: config.foursquare };
    case 'google':
      return { bbox };
  }
}

interface Identity {
  /** Clé → description du doublon (« Déjà dans tes clients (n° 12) ») */
  external: Map<string, string>;
  /** Clé → candidat de cette recherche */
  own: Map<string, ItemSourceRow>;
}

function identity(searchId: number): Identity {
  const external = new Map<string, string>();
  const own = new Map<string, ItemSourceRow>();
  const visible = duplicateVisibility(searchId);
  for (const lead of leadIdentityRows()) {
    const reason = visible.lead(lead.id)
      ? `Déjà dans tes clients (n° ${lead.id})`
      : FOLLOWED_BY_TEAM;
    for (const key of leadKeys(lead)) external.set(key, reason);
  }
  for (const row of itemSourceRows()) {
    const keys = identityKeys(row);
    for (const key of keys) {
      if (row.search_id === searchId) own.set(key, row);
      else if (!external.has(key))
        external.set(
          key,
          visible.search(row.search_id)
            ? `Déjà trouvé par la recherche n° ${row.search_id}`
            : 'Déjà trouvé par une autre recherche',
        );
    }
  }
  return { external, own };
}

/** Rattache les fiches d'un candidat gratuit à un candidat déjà présent dans la recherche, sans écraser ses données */
function attachToItem(row: ItemSourceRow, candidate: MergedCandidate): void {
  const origins = unionOrigins(
    row.origins_json ? JSON.parse(row.origins_json) : [],
    candidate.origins,
  );
  const fieldSources: Record<string, DiscoverySourceId> = row.field_sources_json
    ? (JSON.parse(row.field_sources_json) as Record<string, DiscoverySourceId>)
    : {};
  const fill: Parameters<typeof setItemSourceFields>[1] = { origins, fieldSources };
  const take = (field: 'phone' | 'email' | 'siret' | 'address', value: string | null) => {
    if (row[field] || !value) return;
    fill[field] = value;
    const source = candidate.fieldSources[field];
    if (source) fieldSources[field] = source;
  };
  take('phone', candidate.phone);
  take('email', candidate.email);
  take('siret', candidate.siret);
  take('address', candidate.address);
  if (!row.website && candidate.website) {
    fill.website = candidate.website;
    fill.domain = siteKey(candidate.website);
    if (candidate.fieldSources.website) fieldSources.website = candidate.fieldSources.website;
  }
  if (row.latitude === null && candidate.latitude !== null) {
    fill.latitude = candidate.latitude;
    fill.longitude = candidate.longitude;
  }
  setItemSourceFields(row.id, fill);
}

function blockedReason(candidate: MergedCandidate): string | null {
  const ids = identifiersOf({
    websites: [candidate.website],
    emails: [candidate.email],
    phones: [candidate.phone],
    sirets: [candidate.siret],
    country: candidate.country,
  });
  const rules = matchDoNotContact(ids, dncRules());
  return rules.length ? `Ne plus contacter : ${rules.map(describeRule).join(', ')}` : null;
}

export interface FillPoolInput {
  searchId: number;
  plan: DiscoveryPlan;
  /** Lève une erreur pour arrêter (arrêt demandé) */
  checkStop: () => void;
  progress: (text: string) => void;
}

/**
 * Interroge les sources gratuites cochées et range les nouveaux candidats dans la réserve de la recherche. Idempotent :
 * un candidat déjà en réserve est complété, pas dupliqué. Une source en erreur est notée et passée.
 */
export async function fillPool(input: FillPoolInput): Promise<OpenDataSummary> {
  const { searchId, plan } = input;
  const selection = searchSelection(searchId);
  // Codes, tags et catégories des types de lieux cochés, plus les ajouts faits à la main
  const config = effectiveSourcesConfig(sourcesConfig().config);
  const availability = await sourcesAvailability();
  const finders = (Object.keys(FINDERS) as (keyof typeof FINDERS)[]).filter(
    (source) => selection.sources[source],
  );
  const summary: OpenDataSummary = {
    found: 0,
    matched: 0,
    waiting: 0,
    elsewhere: 0,
    filtered: 0,
    areaError: null,
    sources: [],
  };
  if (finders.length === 0) return summary;

  const stats = storedStats(searchId);
  input.progress('Sources gratuites : recherche de candidats (zone)');
  try {
    stats.area = await resolveArea(selection.areaQuery ?? plan.geography, plan.countries);
    stats.areaError = null;
  } catch (error) {
    stats.area = null;
    stats.areaError =
      error instanceof AreaError ? error.message : `Géocodage impossible : ${String(error)}`;
    saveStats(searchId, stats);
    return { ...summary, areaError: stats.areaError };
  }
  const area = stats.area;
  const kinds = kindsOf(plan.entityType);
  const runStats: SourceRunStat[] = [];
  const all: SourceRecord[] = [];

  for (const source of finders) {
    input.checkStop();
    const stat = (state: SourceRunStat['state'], fetched: number, detail: string | null) =>
      runStats.push({ source, state, fetched, detail, at: nowIso() });
    if (!availability[source].available) {
      stat('skipped', 0, availability[source].reason);
      continue;
    }
    if (FINDERS[source].needsSmallArea && areaSpanDegrees(area) > config.maxAreaDegrees) {
      stat(
        'skipped',
        0,
        `Zone trop large (${areaSpanDegrees(area).toFixed(1)}° > ${config.maxAreaDegrees}°) : précise une ville ou un département`,
      );
      continue;
    }
    const key = queryKey(source, cacheParams(source, area, kinds, config));
    const cached = config.cacheDays > 0 ? cachedQuery(key) : null;
    if (cached) {
      all.push(...cached.records);
      stat(
        'cached',
        cached.records.length,
        `réponse du ${cached.fetchedAt.slice(0, 10)} réutilisée`,
      );
      continue;
    }
    input.progress(`Sources gratuites : recherche de candidats (${source})`);
    try {
      const result = await FINDERS[source].fetch({ area, kinds, config });
      saveRecords(result.records);
      saveQuery({
        key,
        source,
        params: cacheParams(source, area, kinds, config),
        records: result.records,
        detail: result.detail,
        ttlDays: Math.max(config.cacheDays, 0),
      });
      all.push(...result.records);
      stat('ok', result.records.length, result.detail);
    } catch (error) {
      if (error instanceof SourceSkipped) stat('skipped', 0, error.message);
      else stat('error', 0, error instanceof Error ? error.message : String(error));
    }
  }

  // Fusion, puis rangement dans la réserve
  const merged = mergeRecords(all);
  const ids = identity(searchId);
  /** Entrée de la réserve → ce qu'elle est devenue ; deux fiches fusionnées dans la même entrée comptent une fois */
  const touched = new Map<number, 'matched' | 'waiting' | 'filtered' | 'elsewhere'>();
  const existing = poolEntries(searchId);
  const poolByKey = new Map<string, (typeof existing)[number]>();
  for (const entry of existing) for (const key of entry.keys) poolByKey.set(key, entry);
  transaction(() => {
    for (const candidate of merged) {
      const keys = mergedKeys(candidate);
      const pooled = keys.map((key) => poolByKey.get(key)).find((entry) => entry !== undefined);
      if (pooled) {
        const next = absorb(pooled.candidate, candidate);
        const nextKeys = [...new Set([...pooled.keys, ...keys])];
        updatePoolEntry(pooled.id, {
          candidate: next,
          keys: nextKeys,
          score: candidateScore(next),
        });
        pooled.candidate = next;
        pooled.keys = nextKeys;
        for (const key of nextKeys) poolByKey.set(key, pooled);
        if (pooled.itemId !== null) {
          const row = [...ids.own.values()].find((item) => item.id === pooled.itemId);
          if (row) attachToItem(row, next);
        }
        touched.set(
          pooled.id,
          pooled.itemId !== null
            ? 'matched'
            : pooled.state === 'waiting'
              ? 'waiting'
              : pooled.state === 'filtered'
                ? 'filtered'
                : 'elsewhere',
        );
        continue;
      }
      const own = keys.map((key) => ids.own.get(key)).find((row) => row !== undefined);
      const external = keys
        .map((key) => ids.external.get(key))
        .find((value) => value !== undefined);
      const blocked = blockedReason(candidate);
      const filtered = prefilterReason(candidate, {
        area,
        kinds,
        minConfidence: config.overture.minConfidence,
      });
      let state: 'waiting' | 'duplicate' | 'filtered' = 'waiting';
      let reason: string | null = null;
      if (own) {
        attachToItem(own, candidate);
        state = 'duplicate';
        reason = `Déjà dans cette recherche (« ${own.name} ») : sources ajoutées`;
      } else if (blocked) {
        state = 'duplicate';
        reason = blocked;
      } else if (external) {
        state = 'duplicate';
        reason = external;
      } else if (filtered) {
        state = 'filtered';
        reason = filtered;
      }
      const id = insertPoolEntry({
        searchId,
        candidate,
        keys,
        score: candidateScore(candidate),
        state,
        reason,
        itemId: own?.id ?? null,
      });
      touched.set(
        id,
        own
          ? 'matched'
          : state === 'waiting'
            ? 'waiting'
            : state === 'filtered'
              ? 'filtered'
              : 'elsewhere',
      );
      const entry = {
        id,
        searchId,
        candidate,
        keys,
        score: candidateScore(candidate),
        state,
        reason,
        itemId: own?.id ?? null,
      };
      for (const key of keys) poolByKey.set(key, entry);
    }
  });
  stats.sources = runStats;
  saveStats(searchId, stats);
  for (const outcome of touched.values()) summary[outcome] += 1;
  summary.found = touched.size;
  return { ...summary, sources: runStats };
}

/**
 * « Chercher aussi dans les sources ouvertes » : interroge tout de suite les sources gratuites cochées pour
 * la zone de la recherche et remplit sa réserve, sans rien vérifier (aucun appel d'IA, donc gratuit). Les lieux qui
 * correspondent à un candidat de la recherche lui ajoutent leur source (« Trouvé par ») ; les nouveaux attendent dans
 * la réserve que « Trouver d'autres prospects » les vérifie. Une seule exécution à la fois par recherche.
 */
const fillingNow = new Set<number>();

export async function fillPoolNow(searchId: number, plan: DiscoveryPlan): Promise<OpenDataSummary> {
  if (fillingNow.has(searchId))
    throw new OpenDataBusyError('Les sources ouvertes sont déjà en cours d’interrogation.');
  fillingNow.add(searchId);
  try {
    return await fillPool({ searchId, plan, checkStop: () => {}, progress: () => {} });
  } finally {
    fillingNow.delete(searchId);
  }
}

export class OpenDataBusyError extends Error {}

export interface PoolInsertDeps {
  /** Crée le candidat de la recherche (db/discovery insertItem) et renvoie son id */
  insert: (candidate: MergedCandidate, note: string, sources: string[]) => number;
}

/**
 * Verse jusqu'à `wanted` candidats de la réserve dans la recherche (meilleur score d'abord), après un dernier contrôle
 * des doublons (la recherche web a pu trouver le même entre-temps) et l'enrichissement Google si coché.
 */
export async function insertFromPool(
  searchId: number,
  wanted: number,
  deps: PoolInsertDeps,
): Promise<number> {
  const selection = searchSelection(searchId);
  const { config } = sourcesConfig();
  const useGoogle = selection.sources.google && googleAvailable();
  const stats = storedStats(searchId);
  let inserted = 0;
  for (const entry of poolEntries(searchId, 'waiting')) {
    if (inserted >= wanted) break;
    let candidate = entry.candidate;
    const ids = identity(searchId);
    const own = entry.keys.map((key) => ids.own.get(key)).find((row) => row !== undefined);
    if (own) {
      attachToItem(own, candidate);
      updatePoolEntry(entry.id, {
        state: 'duplicate',
        reason: `Déjà dans cette recherche (« ${own.name} ») : sources ajoutées`,
        itemId: own.id,
      });
      continue;
    }
    if (useGoogle && (!candidate.phone || !candidate.website)) {
      const lookup = await googleLookup(
        {
          name: candidate.name,
          city: candidate.city,
          country: candidate.country,
          latitude: candidate.latitude,
          longitude: candidate.longitude,
        },
        config.google.monthlyCap,
      );
      if (lookup.status === 'found') {
        candidate = absorb(candidate, mergeGroup([lookup.record]));
        if (lookup.record.closed) {
          candidate = { ...candidate, closed: true, closedBy: 'google' };
        }
        stats.googleEnriched += 1;
      }
    }
    const keys = mergedKeys(candidate);
    const external = keys.map((key) => ids.external.get(key)).find((value) => value !== undefined);
    const blocked = blockedReason(candidate);
    if (candidate.closed) {
      updatePoolEntry(entry.id, {
        candidate,
        keys,
        state: 'filtered',
        reason: 'Fermé selon Google',
      });
      continue;
    }
    if (blocked || external) {
      updatePoolEntry(entry.id, {
        candidate,
        keys,
        state: 'duplicate',
        reason: blocked ?? external ?? null,
      });
      continue;
    }
    const sources = candidate.origins
      .map((origin) => origin.url)
      .filter((url): url is string => !!url);
    const itemId = deps.insert(candidate, discoveryNoteOf(candidate), sources);
    setItemSourceFields(itemId, {
      origins: candidate.origins,
      fieldSources: candidate.fieldSources,
      phone: candidate.phone,
      email: candidate.email,
      siret: candidate.siret,
      address: candidate.address,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
    });
    updatePoolEntry(entry.id, { candidate, keys, state: 'inserted', reason: null, itemId });
    inserted += 1;
  }
  saveStats(searchId, stats);
  return inserted;
}
