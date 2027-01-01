/** Access to lead searches (discovery_searches) and their candidates (discovery_items). */
import { and, asc, desc, eq, inArray, isNull, max, ne, sql } from 'drizzle-orm';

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
import { discoveryItems, discoverySearches } from '../schema.js';

export type SearchRow = typeof discoverySearches.$inferSelect;
export type ItemRow = typeof discoveryItems.$inferSelect;

const parse = <T>(value: string | null, fallback: T): T =>
  value ? (JSON.parse(value) as T) : fallback;

/** Candidate kept as this lead, the most recent if there are several */
export function leadOrigin(leadId: number): LeadOrigin | null {
  const row = db()
    .select({
      id: discoveryItems.id,
      search_id: discoveryItems.search_id,
      google_maps_url: discoveryItems.google_maps_url,
    })
    .from(discoveryItems)
    .where(eq(discoveryItems.lead_id, leadId))
    .orderBy(desc(discoveryItems.id))
    .limit(1)
    .get();
  if (!row) return null;
  return { searchId: row.search_id, itemId: row.id, googleMapsUrl: safeUrl(row.google_maps_url) };
}

export function getSearchRow(id: number): SearchRow {
  const row = db().select().from(discoverySearches).where(eq(discoverySearches.id, id)).get();
  if (!row) throw new NotFoundError('Search not found');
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

/** Labels of the mandatory criteria, the plan's area added to the last one */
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
 * Row → candidate; links are filtered again (http/https only) on top of the filtering at write time. Qualification is
 * computed here with the settings threshold: changing the threshold requalifies all candidates right away.
 */
/** Source of a contact detail added by hand, in place of the cited page */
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

/** New, verified and qualified (mandatory criteria, checks, score threshold): counts toward the target */
export function isQualified(item: DiscoveryItem): boolean {
  return (
    item.status !== 'duplicate' &&
    item.status !== 'blocked' &&
    item.qualification?.status === 'qualified'
  );
}

export function listItems(searchId: number): DiscoveryItem[] {
  const rows = db()
    .select()
    .from(discoveryItems)
    .where(eq(discoveryItems.search_id, searchId))
    .orderBy(
      isNull(discoveryItems.fit_score),
      desc(discoveryItems.fit_score),
      asc(discoveryItems.id),
    )
    .all();
  const threshold = currentSettings().qualificationThreshold;
  return rows.map((row) => toItem(row, threshold));
}

/** Candidates rejected in other searches: never proposed again */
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
  return db()
    .select({
      id: discoveryItems.id,
      searchId: discoveryItems.search_id,
      name: discoveryItems.name,
      website: discoveryItems.website,
      domain: discoveryItems.domain,
      city: discoveryItems.city,
      phone: discoveryItems.phone,
      country: discoveryItems.country,
    })
    .from(discoveryItems)
    .where(and(eq(discoveryItems.status, 'rejected'), ne(discoveryItems.search_id, searchId)))
    .all();
}

export function getItems(ids: readonly number[]): DiscoveryItem[] {
  if (ids.length === 0) return [];
  const rows = db()
    .select()
    .from(discoveryItems)
    .where(inArray(discoveryItems.id, [...ids]))
    .all();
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
        (item) => item.status === 'pending' && item.qualification?.status === 'to_check',
      ).length,
      notQualified: items.filter(
        (item) => item.status === 'pending' && item.qualification?.status === 'not_qualified',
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

/** Searches that replay this one with the other provider */
export function searchReplays(id: number): DiscoverySearchLink[] {
  const rows = db()
    .select()
    .from(discoverySearches)
    .where(eq(discoverySearches.replay_of, id))
    .orderBy(asc(discoverySearches.id))
    .all();
  return rows.map(toSearchLink);
}

/** Searches, newest first; `userId`: only those of this account (salesperson) */
export function listSearches(userId: number | null = null): DiscoverySearchSummary[] {
  const rows = db()
    .select()
    .from(discoverySearches)
    .where(userId === null ? undefined : eq(discoverySearches.user_id, userId))
    .orderBy(desc(discoverySearches.created_at))
    .limit(200)
    .all();
  return rows.map((row) => toSearchSummary(row, listItems(row.id)));
}

const planColumns = (plan: DiscoveryPlan) => ({
  entity_type: plan.entityType,
  geography: JSON.stringify({ label: plan.geography, countries: plan.countries }),
  criteria_json: JSON.stringify(plan.criteria),
  enrichments_json: JSON.stringify(plan.enrichments),
  queries_json: JSON.stringify(plan.searchQueries),
  terms_json: plan.terms ? JSON.stringify(plan.terms) : null,
});

export function insertSearch(input: {
  prompt: string;
  plan: DiscoveryPlan;
  targetCount: number;
  model: string;
  verifyModel: string;
  /** Claude by default */
  provider?: AiProvider;
  verifyProvider?: AiProvider;
  /** Search replayed with the other provider, its cap and sources carried over */
  replayOf?: { id: number; maxUsd: number | null };
  copyOf?: { id: number; maxUsd: number | null; journey: Journey };
  /** Learned instructions frozen on the search */
  rules?: { json: string; hash: string };
}): number {
  const now = nowIso();
  const source = input.copyOf ?? input.replayOf;
  const sources = source
    ? db()
        .select({ sources_json: discoverySearches.sources_json })
        .from(discoverySearches)
        .where(eq(discoverySearches.id, source.id))
        .get()
    : undefined;
  return db()
    .insert(discoverySearches)
    .values({
      prompt: input.prompt,
      ...planColumns(input.plan),
      target_count: input.targetCount,
      model: input.model,
      verify_model: input.verifyModel,
      provider: input.provider ?? 'claude',
      verify_provider: input.verifyProvider ?? 'claude',
      replay_of: input.replayOf?.id ?? null,
      max_usd: source?.maxUsd ?? null,
      sources_json: sources?.sources_json ?? null,
      rules_json: input.rules?.json ?? null,
      rules_hash: input.rules?.hash ?? null,
      status: 'draft',
      journey: input.copyOf?.journey ?? 'call_first',
      // The search belongs to the account that creates it (or replays it)
      user_id: currentUserId(),
      created_at: now,
      updated_at: now,
    })
    .returning({ id: discoverySearches.id })
    .get().id;
}

export function updateSearchPlan(id: number, plan: DiscoveryPlan, targetCount: number): void {
  db()
    .update(discoverySearches)
    .set({ ...planColumns(plan), target_count: targetCount, updated_at: nowIso() })
    .where(eq(discoverySearches.id, id))
    .run();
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
    /** Own cap; null = default cap */
    max_usd: number | null;
    /** Frozen learned instructions */
    rules_json: string | null;
    rules_hash: string | null;
    /** Journey of the kept leads */
    journey: Journey;
  }>,
): void {
  // A field left undefined is not touched
  db()
    .update(discoverySearches)
    .set({ ...fields, updated_at: nowIso() })
    .where(eq(discoverySearches.id, id))
    .run();
}

export function deleteSearch(id: number): void {
  db().delete(discoverySearches).where(eq(discoverySearches.id, id)).run();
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
  return db()
    .insert(discoveryItems)
    .values({
      search_id: input.searchId,
      name: input.name,
      website: input.website,
      domain: input.domain,
      city: input.city,
      country: input.country,
      discovery_note: input.discoveryNote,
      sources_json: JSON.stringify(input.sources),
      found_via_json: input.foundVia ? JSON.stringify(input.foundVia) : null,
      // Duplicates and blocked contacts: no verification (we don't pay for them)
      verify_state: input.status === 'pending' ? 'queued' : 'done',
      status: input.status,
      status_reason: input.statusReason,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: discoveryItems.id })
    .get().id;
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
  /** What we plan to sell them, JSON */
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
  // A field left undefined is not touched
  db()
    .update(discoveryItems)
    .set({ ...fields, updated_at: nowIso() })
    .where(eq(discoveryItems.id, id))
    .run();
}

/** Candidates awaiting verification (or whose verification was interrupted) */
export function itemsToVerify(searchId: number): DiscoveryItem[] {
  return listItems(searchId).filter(
    (item) =>
      item.status === 'pending' &&
      (item.verifyState === 'queued' || item.verifyState === 'running'),
  );
}

/** At startup: searches cut off by a server stop switch to “interrompue” */
export function markInterruptedSearches(): void {
  db()
    .update(discoverySearches)
    .set({ status: 'interrupted', progress: null, updated_at: nowIso() })
    .where(inArray(discoverySearches.status, ['queued', 'running']))
    .run();
}

/** Its best score, from one search to another */
export function leadScore(leadId: number): number | null {
  const row = db()
    .select({ score: max(discoveryItems.fit_score) })
    .from(discoveryItems)
    .where(eq(discoveryItems.lead_id, leadId))
    .get();
  return row?.score ?? null;
}

/** An AI call made for this search */
export function addSearchCost(cost: {
  searchId: number;
  usd: number;
  eur: number;
  webSearches: number;
}): void {
  db()
    .update(discoverySearches)
    .set({
      cost_usd: sql`${discoverySearches.cost_usd} + ${cost.usd}`,
      cost_eur: sql`${discoverySearches.cost_eur} + ${cost.eur}`,
      web_searches: sql`${discoverySearches.web_searches} + ${cost.webSearches}`,
    })
    .where(eq(discoverySearches.id, cost.searchId))
    .run();
}
