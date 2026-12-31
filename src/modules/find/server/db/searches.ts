/**
 * Accès aux recherches de prospects (discovery_searches) et à leurs candidats (discovery_items).
 */
import {
  type AiProvider,
  currentSettings,
  currentUserId,
  db,
  isLiveLead,
  type Journey,
  NotFoundError,
  nowIso,
  parseWebsites,
  safeInstagram,
  safeUrl,
  type SalesPlan,
  searchFit,
} from '../../../../sdk/server.js';
import {
  DISCOVERY_MANDATORY_CRITERIA,
  type DiscoveryChecks,
  type DiscoveryOrigin,
  type DiscoveryProvenance,
  type DiscoverySourceId,
} from '../../shared/types.js';
import type { LeadOrigin } from '../../shared/types.js';
import type {
  DiscoveryCriterionResult,
  DiscoveryEnrichmentValue,
  DiscoveryItem,
  DiscoveryItemStatus,
  DiscoveryPlan,
  DiscoverySearchLink,
  DiscoverySearchStatus,
  DiscoverySearchSummary,
  DiscoveryVerifyState,
  PlanTerms,
  RejectReasonCode,
} from '../../shared/types.js';
import { qualify } from '../qualification/rules.js';

export interface SearchRow {
  id: number;
  prompt: string;
  title: string | null;
  entity_type: DiscoveryPlan['entityType'];
  geography: string | null;
  criteria_json: string;
  enrichments_json: string;
  queries_json: string;
  /** Le métier dans les mots des bases gratuites ; null pour une recherche d'avant */
  terms_json: string | null;
  target_count: number;
  model: string;
  verify_model: string;
  /** Fournisseur de la découverte et de la vérification */
  provider: AiProvider;
  verify_provider: AiProvider;
  status: DiscoverySearchStatus;
  progress: string | null;
  error: string | null;
  stop_requested: number;
  rounds: number;
  cost_eur: number;
  /** Dépense en dollars */
  cost_usd: number;
  /** Plafond propre à la recherche, en dollars ; null = plafond par défaut */
  max_usd: number | null;
  web_searches: number;
  queries_run_json: string;
  /** Recherche d'origine quand celle-ci la rejoue avec l'autre fournisseur */
  replay_of: number | null;
  /** Consignes apprises figées sur la recherche (JSON [{ id, text }]) et leur empreinte. */
  rules_json: string | null;
  rules_hash: string | null;
  /** Parcours donné aux prospects gardés */
  journey: Journey;
  created_at: string;
  updated_at: string;
}

export interface ItemRow {
  id: number;
  search_id: number;
  name: string;
  website: string | null;
  domain: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  google_maps_url: string | null;
  entity_type: DiscoveryItem['entityType'];
  discovery_note: string | null;
  criteria_json: string | null;
  enrichments_json: string | null;
  contact_sources_json: string | null;
  fit_score: number | null;
  fit_reason: string | null;
  sources_json: string;
  verify_state: DiscoveryVerifyState;
  verify_error: string | null;
  status: DiscoveryItemStatus;
  status_reason: string | null;
  lead_id: number | null;
  sales_plan?: string | null;
  /** Autres sites, tableau JSON d'adresses */
  other_websites?: string | null;
  mandatory_json: string | null;
  checks_json: string | null;
  found_via_json: string | null;
  pages_read_json: string | null;
  siret: string | null;
  origins_json: string | null;
  field_sources_json: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Raison de l'écart */
  reject_code: RejectReasonCode | null;
  reject_note: string | null;
  created_at: string;
  updated_at: string;
}

const parse = <T>(value: string | null, fallback: T): T =>
  value ? (JSON.parse(value) as T) : fallback;

/** Candidat gardé comme ce prospect, le plus récent s'il y en a plusieurs */
export function leadOrigin(leadId: number): LeadOrigin | null {
  const row = db()
    .prepare(
      'SELECT id, search_id, google_maps_url FROM discovery_items WHERE lead_id = ? ORDER BY id DESC LIMIT 1',
    )
    .get(leadId) as { id: number; search_id: number; google_maps_url: string | null } | undefined;
  if (!row) return null;
  return { searchId: row.search_id, itemId: row.id, googleMapsUrl: safeUrl(row.google_maps_url) };
}

export function getSearchRow(id: number): SearchRow {
  const row = db().prepare('SELECT * FROM discovery_searches WHERE id = ?').get(id) as
    SearchRow | undefined;
  if (!row) throw new NotFoundError('Recherche introuvable');
  return row;
}

export function searchPlan(row: SearchRow): DiscoveryPlan {
  const geography = parse<{ label: string; countries: string[] }>(row.geography, {
    label: '',
    countries: [],
  });
  return {
    entityType: row.entity_type,
    geography: geography.label,
    countries: geography.countries,
    criteria: parse<string[]>(row.criteria_json, []),
    enrichments: parse(row.enrichments_json, []),
    searchQueries: parse<string[]>(row.queries_json, []),
    ...(row.terms_json ? { terms: JSON.parse(row.terms_json) as PlanTerms } : {}),
  };
}

const safeList = (urls: string[]): string[] =>
  urls.map((url) => safeUrl(url)).filter((url): url is string => url !== null);

/** Libellés des critères obligatoires, la zone du plan ajoutée au dernier */
export function mandatoryLabels(geography: string): string[] {
  const { active, area } = DISCOVERY_MANDATORY_CRITERIA;
  const where = geography.trim();
  return [active.label, searchFit().label, where ? `${area.label} (${where})` : area.label];
}

const safeResults = (json: string | null): DiscoveryCriterionResult[] =>
  parse<DiscoveryCriterionResult[]>(json, []).map((result) => ({
    ...result,
    sources: safeList(result.sources),
  }));

function safeChecks(checks: DiscoveryChecks | null): DiscoveryChecks | null {
  if (!checks) return null;
  return {
    ...checks,
    website: {
      ...checks.website,
      url: safeUrl(checks.website.url),
      finalUrl: safeUrl(checks.website.finalUrl),
    },
  };
}

/**
 * Ligne → candidat ; les liens sont refiltrés (http/https seulement) en plus du filtrage à l'écriture. La qualification
 * est calculée ici avec le seuil des réglages : changer le seuil requalifie tout de suite tous les candidats.
 */
/** Source d'une coordonnée ajoutée à la main, à la place de la page citée */
export const MANUAL_SOURCE = 'manual';

export function toItem(
  row: ItemRow,
  threshold = currentSettings().qualificationThreshold,
): DiscoveryItem {
  const criteria = safeResults(row.criteria_json);
  const mandatory = safeResults(row.mandatory_json);
  const checks = safeChecks(parse<DiscoveryChecks | null>(row.checks_json, null));
  const foundVia = parse<DiscoveryProvenance | null>(row.found_via_json, null);
  const enrichments = Object.fromEntries(
    Object.entries(parse<Record<string, DiscoveryEnrichmentValue>>(row.enrichments_json, {})).map(
      ([key, value]) => [key, { ...value, sources: safeList(value.sources) }],
    ),
  );
  const rawSources = parse<Record<string, string | null>>(row.contact_sources_json, {});
  const contactSources = Object.fromEntries(
    Object.entries(rawSources).map(([key, value]) => [key, safeUrl(value)]),
  );
  return {
    id: row.id,
    searchId: row.search_id,
    name: row.name,
    website: safeUrl(row.website),
    otherWebsites: parseWebsites(row.other_websites),
    domain: row.domain,
    city: row.city,
    country: row.country,
    phone: row.phone,
    email: row.email,
    instagram: safeInstagram(row.instagram),
    googleMapsUrl: safeUrl(row.google_maps_url),
    entityType: row.entity_type,
    discoveryNote: row.discovery_note,
    criteria,
    enrichments,
    contactSources,
    manualFields: (['phone', 'email'] as const).filter(
      (field) => rawSources[field] === MANUAL_SOURCE,
    ),
    fitScore: row.fit_score,
    fitReason: row.fit_reason,
    sources: safeList(parse<string[]>(row.sources_json, [])),
    verifyState: row.verify_state,
    verifyError: row.verify_error,
    status: row.status,
    statusReason: row.status_reason,
    rejectReason:
      row.status === 'rejected' && (row.reject_code || row.reject_note)
        ? { code: row.reject_code, note: row.reject_note }
        : null,
    leadId: row.lead_id !== null && isLiveLead(row.lead_id) ? row.lead_id : null,
    salesPlan: parse<SalesPlan | null>(row.sales_plan ?? null, null),
    mandatory,
    checks,
    qualification:
      row.verify_state === 'done' && row.criteria_json !== null
        ? qualify({
            mandatoryLabels: mandatoryLabels(''),
            mandatory,
            criteria,
            fitScore: row.fit_score,
            entityType: row.entity_type,
            checks,
            googleMapsUrl: safeUrl(row.google_maps_url),
            threshold,
          })
        : null,
    foundVia: foundVia ? { ...foundVia, sources: safeList(foundVia.sources) } : null,
    pagesRead: safeList(parse<string[]>(row.pages_read_json, [])),
    siret: row.siret,
    origins: parse<DiscoveryOrigin[]>(row.origins_json, []).map((origin) => ({
      ...origin,
      url: safeUrl(origin.url),
    })),
    fieldSources: parse<Record<string, DiscoverySourceId>>(row.field_sources_json, {}),
    address: row.address,
  };
}

/** Nouveau, vérifié et qualifié (critères obligatoires, contrôles, seuil de score) : compte dans l'objectif */
export function isQualified(item: DiscoveryItem): boolean {
  return (
    item.status !== 'duplicate' &&
    item.status !== 'blocked' &&
    item.qualification?.status === 'qualifie'
  );
}

export function listItems(searchId: number): DiscoveryItem[] {
  const rows = db()
    .prepare(
      `SELECT * FROM discovery_items WHERE search_id = ? ORDER BY fit_score IS NULL, fit_score DESC, id ASC`,
    )
    .all(searchId) as unknown as ItemRow[];
  const threshold = currentSettings().qualificationThreshold;
  return rows.map((row) => toItem(row, threshold));
}

/** Candidats écartés dans les autres recherches : jamais reproposés */
export function rejectedElsewhere(searchId: number): {
  id: number;
  searchId: number;
  name: string;
  website: string | null;
  domain: string | null;
  city: string | null;
  phone: string | null;
  country: string | null;
}[] {
  return (
    db()
      .prepare(
        "SELECT id, search_id, name, website, domain, city, phone, country FROM discovery_items WHERE status = 'rejected' AND search_id != ?",
      )
      .all(searchId) as {
      id: number;
      search_id: number;
      name: string;
      website: string | null;
      domain: string | null;
      city: string | null;
      phone: string | null;
      country: string | null;
    }[]
  ).map(({ search_id, ...item }) => ({ ...item, searchId: search_id }));
}

export function getItems(ids: readonly number[]): DiscoveryItem[] {
  if (ids.length === 0) return [];
  const rows = db()
    .prepare(`SELECT * FROM discovery_items WHERE id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids) as unknown as ItemRow[];
  const threshold = currentSettings().qualificationThreshold;
  return rows.map((row) => toItem(row, threshold));
}

export function toSearchSummary(row: SearchRow, items: DiscoveryItem[]): DiscoverySearchSummary {
  const count = (status: DiscoveryItemStatus) =>
    items.filter((item) => item.status === status).length;
  return {
    id: row.id,
    prompt: row.prompt,
    title: row.title,
    status: row.status,
    progress: row.progress,
    error: row.error,
    targetCount: row.target_count,
    costUsd: row.cost_usd,
    maxUsd: row.max_usd,
    webSearches: row.web_searches,
    model: row.model,
    verifyModel: row.verify_model,
    provider: row.provider,
    verifyProvider: row.verify_provider,
    replayOf: row.replay_of,
    journey: row.journey ?? 'call_first',
    counts: {
      total: items.length,
      pending: count('pending'),
      accepted: count('accepted'),
      rejected: count('rejected'),
      duplicate: count('duplicate'),
      blocked: count('blocked'),
      qualified: items.filter(isQualified).length,
      toReview: items.filter(
        (item) => item.status === 'pending' && item.qualification?.status === 'a_verifier',
      ).length,
      notQualified: items.filter(
        (item) => item.status === 'pending' && item.qualification?.status === 'non_qualifie',
      ).length,
      verifying: items.filter(
        (item) =>
          (item.verifyState === 'queued' || item.verifyState === 'running') &&
          item.status !== 'duplicate' &&
          item.status !== 'blocked',
      ).length,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toSearchLink(row: SearchRow): DiscoverySearchLink {
  return {
    id: row.id,
    provider: row.provider,
    model: row.model,
    status: row.status,
    costUsd: row.cost_usd,
  };
}

/** Recherches qui rejouent celle-ci avec l'autre fournisseur */
export function searchReplays(id: number): DiscoverySearchLink[] {
  const rows = db()
    .prepare('SELECT * FROM discovery_searches WHERE replay_of = ? ORDER BY id ASC')
    .all(id) as unknown as SearchRow[];
  return rows.map(toSearchLink);
}

/** Recherches, les plus récentes d'abord ; `userId` : celles de ce compte seulement (commercial) */
export function listSearches(userId: number | null = null): DiscoverySearchSummary[] {
  const rows = db()
    .prepare(
      `SELECT * FROM discovery_searches ${userId === null ? '' : 'WHERE user_id = ?'}
       ORDER BY created_at DESC LIMIT 200`,
    )
    .all(...(userId === null ? [] : [userId])) as unknown as SearchRow[];
  return rows.map((row) => toSearchSummary(row, listItems(row.id)));
}

export function insertSearch(input: {
  prompt: string;
  plan: DiscoveryPlan;
  targetCount: number;
  model: string;
  verifyModel: string;
  /** Claude par défaut */
  provider?: AiProvider;
  verifyProvider?: AiProvider;
  /** Recherche rejouée avec l'autre fournisseur, son plafond et ses sources repris */
  replayOf?: { id: number; maxUsd: number | null };
  copyOf?: { id: number; maxUsd: number | null; journey: Journey };
  /** Consignes apprises figées sur la recherche */
  rules?: { json: string; hash: string };
}): number {
  const now = nowIso();
  const source = input.copyOf ?? input.replayOf;
  const result = db()
    .prepare(
      `INSERT INTO discovery_searches (prompt, entity_type, geography, criteria_json, enrichments_json, queries_json,
        target_count, model, verify_model, provider, verify_provider, replay_of, max_usd, sources_json, rules_json,
        rules_hash, terms_json, status, journey, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        (SELECT sources_json FROM discovery_searches WHERE id = ?), ?, ?, ?, 'draft', ?, ?, ?, ?)`,
    )
    .run(
      input.prompt,
      input.plan.entityType,
      JSON.stringify({ label: input.plan.geography, countries: input.plan.countries }),
      JSON.stringify(input.plan.criteria),
      JSON.stringify(input.plan.enrichments),
      JSON.stringify(input.plan.searchQueries),
      input.targetCount,
      input.model,
      input.verifyModel,
      input.provider ?? 'claude',
      input.verifyProvider ?? 'claude',
      input.replayOf?.id ?? null,
      source?.maxUsd ?? null,
      source?.id ?? null,
      input.rules?.json ?? null,
      input.rules?.hash ?? null,
      input.plan.terms ? JSON.stringify(input.plan.terms) : null,
      input.copyOf?.journey ?? 'call_first',
      // La recherche appartient au compte qui la crée (ou la rejoue)
      currentUserId(),
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function updateSearchPlan(id: number, plan: DiscoveryPlan, targetCount: number): void {
  db()
    .prepare(
      `UPDATE discovery_searches SET entity_type = ?, geography = ?, criteria_json = ?, enrichments_json = ?,
        queries_json = ?, terms_json = ?, target_count = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      plan.entityType,
      JSON.stringify({ label: plan.geography, countries: plan.countries }),
      JSON.stringify(plan.criteria),
      JSON.stringify(plan.enrichments),
      JSON.stringify(plan.searchQueries),
      plan.terms ? JSON.stringify(plan.terms) : null,
      targetCount,
      nowIso(),
      id,
    );
}

export function updateSearch(
  id: number,
  fields: Partial<{
    title: string | null;
    status: DiscoverySearchStatus;
    progress: string | null;
    error: string | null;
    stop_requested: number;
    rounds: number;
    target_count: number;
    queries_run_json: string;
    /** Plafond propre ; null = plafond par défaut */
    max_usd: number | null;
    /** Consignes apprises figées */
    rules_json: string | null;
    rules_hash: string | null;
    /** Parcours des prospects gardés */
    journey: Journey;
  }>,
): void {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  entries.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE discovery_searches SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...entries.map(([, value]) => value as string | number | null), id);
}

export function deleteSearch(id: number): void {
  db().prepare('DELETE FROM discovery_searches WHERE id = ?').run(id);
}

export function insertItem(input: {
  searchId: number;
  name: string;
  website: string | null;
  domain: string | null;
  city: string | null;
  country: string | null;
  discoveryNote: string | null;
  sources: string[];
  foundVia: DiscoveryProvenance | null;
  status: DiscoveryItemStatus;
  statusReason: string | null;
}): number {
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO discovery_items (search_id, name, website, domain, city, country, discovery_note, sources_json,
        found_via_json, verify_state, status, status_reason, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.searchId,
      input.name,
      input.website,
      input.domain,
      input.city,
      input.country,
      input.discoveryNote,
      JSON.stringify(input.sources),
      input.foundVia ? JSON.stringify(input.foundVia) : null,
      // Doublons et contacts bloqués : pas de vérification (on ne paie pas pour eux)
      input.status === 'pending' ? 'queued' : 'done',
      input.status,
      input.statusReason,
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export type ItemUpdate = Partial<{
  name: string;
  website: string | null;
  domain: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  google_maps_url: string | null;
  entity_type: DiscoveryItem['entityType'];
  criteria_json: string | null;
  enrichments_json: string | null;
  contact_sources_json: string | null;
  fit_score: number | null;
  fit_reason: string | null;
  sources_json: string;
  verify_state: DiscoveryVerifyState;
  verify_error: string | null;
  status: DiscoveryItemStatus;
  status_reason: string | null;
  lead_id: number | null;
  /** Ce qu'on compte lui vendre, JSON */
  sales_plan: string | null;
  other_websites: string | null;
  mandatory_json: string | null;
  checks_json: string | null;
  pages_read_json: string | null;
  siret: string | null;
  field_sources_json: string | null;
  reject_code: RejectReasonCode | null;
  reject_note: string | null;
}>;

export function updateItem(id: number, fields: ItemUpdate): void {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  entries.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE discovery_items SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...entries.map(([, value]) => value as string | number | null), id);
}

/** Candidats qui attendent leur vérification (ou dont la vérification a été interrompue) */
export function itemsToVerify(searchId: number): DiscoveryItem[] {
  return listItems(searchId).filter(
    (item) =>
      item.status === 'pending' &&
      (item.verifyState === 'queued' || item.verifyState === 'running'),
  );
}

/** Au démarrage : les recherches coupées par un arrêt du serveur passent à « interrompue » */
export function markInterruptedSearches(): void {
  db()
    .prepare(
      "UPDATE discovery_searches SET status = 'interrupted', progress = NULL, updated_at = ? WHERE status IN ('queued', 'running')",
    )
    .run(nowIso());
}

/** Sa meilleure note, d'une recherche à l'autre */
export function leadScore(leadId: number): number | null {
  const row = db()
    .prepare('SELECT MAX(fit_score) AS score FROM discovery_items WHERE lead_id = ?')
    .get(leadId) as { score: number | null };
  return row.score;
}

/** Un appel à l'IA fait pour cette recherche */
export function addSearchCost(cost: {
  searchId: number;
  usd: number;
  eur: number;
  webSearches: number;
}): void {
  db()
    .prepare(
      'UPDATE discovery_searches SET cost_usd = cost_usd + ?, cost_eur = cost_eur + ?, web_searches = web_searches + ? WHERE id = ?',
    )
    .run(cost.usd, cost.eur, cost.webSearches, cost.searchId);
}
