/**
 * Pure logic of lead search: plan cleanup, candidate deduplication, aggregation of criteria into a score, sources
 * actually consulted, exclusion for “Find more”, cost estimate and cap. No dependency on the database or the API:
 * tested in logic.spec.ts.
 */
import {
  type AiProvider,
  costUsd,
  normalizePhone,
  normalizeSourceUrl,
  normalizeUrl,
  type SearchQueryResult,
  seenUrlSet,
  simplifyText,
  siteKey,
  type TokenUsage,
  trade,
  wasSeen,
} from '../../../../sdk/server.js';
import type {
  DiscoveryCostEstimate,
  DiscoveryCriterionResult,
  DiscoveryEnrichment,
  DiscoveryPlan,
  DiscoveryVerdict,
} from '../../shared/types.js';
import { cleanTerms } from '../sources/config.js';

// --- Plan ------------------------------------------------------------------------------------------------------------

/** Columns always present (on top of the contact details: site, phone, email, Instagram, city, Google Maps) */
export const defaultEnrichments = (): readonly DiscoveryEnrichment[] => [
  ...trade()
    .columns.filter(({ always }) => always)
    .map(({ key, label, description }) => ({ key, label, description })),
  {
    key: 'avis_google',
    label: 'Avis Google',
    description:
      'Note et nombre d’avis Google (« 4,7 / 5, 132 avis »), avec la date du plus récent si visible.',
  },
];

export const MAX_CRITERIA = 8;
export const MAX_ENRICHMENTS = 8;
export const MAX_QUERIES = 15;
export const MIN_TARGET = 1;
export const MAX_TARGET = 100;

const cleanLines = (values: readonly string[], max: number, maxLength: number): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const value = raw.replace(/\s+/g, ' ').trim().slice(0, maxLength);
    const key = simplifyText(value);
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length >= max) break;
  }
  return result;
};

/** Enrichment key: ASCII snake_case, 40 characters at most */
export function enrichmentKey(raw: string): string {
  return simplifyText(raw).replace(/\s+/g, '_').slice(0, 40) || 'colonne';
}

/**
 * Clean, bounded plan, whether it comes from Claude or the user: deduplicated criteria (1 to 8), default columns always
 * present and unique keys, deduplicated queries, countries as uppercase ISO codes.
 */
export function normalizePlan(plan: DiscoveryPlan): DiscoveryPlan {
  const enrichments: DiscoveryEnrichment[] = [];
  const keys = new Set<string>();
  for (const enrichment of [...defaultEnrichments(), ...plan.enrichments]) {
    const key = enrichmentKey(enrichment.key || enrichment.label);
    const label = enrichment.label.trim().slice(0, 60);
    if (keys.has(key) || !label) continue;
    keys.add(key);
    enrichments.push({ key, label, description: enrichment.description.trim().slice(0, 300) });
    if (enrichments.length >= MAX_ENRICHMENTS) break;
  }
  return {
    entityType: plan.entityType,
    geography: plan.geography.trim().slice(0, 200),
    countries: [
      ...new Set(
        plan.countries
          .map((code) => code.trim().toUpperCase())
          .filter((code) => /^[A-Z]{2}$/.test(code)),
      ),
    ].slice(0, 10),
    criteria: cleanLines(plan.criteria, MAX_CRITERIA, 200),
    enrichments,
    searchQueries: cleanLines(plan.searchQueries, MAX_QUERIES, 200),
    ...(plan.terms ? { terms: cleanTerms(plan.terms) } : {}),
  };
}

export function clampTarget(value: number): number {
  return Math.min(MAX_TARGET, Math.max(MIN_TARGET, Math.round(value)));
}

// --- Deduplication
// -----------------------------------------------------------------------------------------------------

export interface CandidateIdentity {
  name: string;
  website?: string | null;
  city?: string | null;
  phone?: string | null;
  country?: string | null;
}

/**
 * A candidate's keys: site (domain, or facebook.com/page), phone (E.164) and simplified name + city. Two candidates
 * that share a key are the same business.
 */
export function candidateKeys(candidate: CandidateIdentity): string[] {
  const keys: string[] = [];
  const site = siteKey(candidate.website);
  if (site) keys.push(`site:${site}`);
  const phone = normalizePhone(candidate.phone, candidate.country);
  if (phone) keys.push(`phone:${phone}`);
  const name = simplifyText(candidate.name);
  if (name) keys.push(`name:${name}|${simplifyText(candidate.city)}`);
  return keys;
}

/**
 * Separates new candidates from duplicates (among themselves and with already known keys). `known` is filled with the
 * keys of the new candidates.
 */
export function dedupeCandidates<T extends CandidateIdentity>(
  candidates: readonly T[],
  known: Set<string>,
): { fresh: T[]; duplicates: T[] } {
  const fresh: T[] = [];
  const duplicates: T[] = [];
  for (const candidate of candidates) {
    const keys = candidateKeys(candidate);
    if (keys.length === 0 || keys.some((key) => known.has(key))) {
      duplicates.push(candidate);
      continue;
    }
    for (const key of keys) known.add(key);
    fresh.push(candidate);
  }
  return { fresh, duplicates };
}

// --- Sources
// -----------------------------------------------------------------------------------------------------------

/** Keeps the sources actually consulted during the call (original URLs, deduplicated); Claude cannot invent any */
export function keepSeenSources(sources: readonly string[], seen: ReadonlySet<string>): string[] {
  const kept: string[] = [];
  const keys = new Set<string>();
  for (const source of sources) {
    const key = normalizeSourceUrl(source);
    if (!key || keys.has(key) || !wasSeen(source, seen)) continue;
    keys.add(key);
    kept.push(normalizeUrl(source)!);
  }
  return kept;
}

/**
 * Query that surfaced the candidate: the first query with a result that is one of its sources (or a page of its site).
 * null when it was seen on a page read directly (an open directory, for example).
 */
export function findOriginQuery(
  sources: readonly string[],
  website: string | null,
  queries: readonly SearchQueryResult[],
): string | null {
  const wanted = seenUrlSet(sources);
  const host = website ? normalizeSourceUrl(website)?.split('/')[0] : null;
  for (const entry of queries) {
    for (const url of entry.urls) {
      if (wasSeen(url, wanted)) return entry.query;
      if (host && normalizeSourceUrl(url)?.split('/')[0] === host) return entry.query;
    }
  }
  return null;
}

/** Host (without www) of a seen URL: used to keep a candidate's site only if a page of that site was seen */
export function seenHosts(seen: ReadonlySet<string>): Set<string> {
  return new Set([...seen].map((url) => url.split('/')[0]!));
}

// --- Criteria and score ----------------------------------------------------------------------------------------------

/**
 * Puts Claude's verdicts back in the order of the search criteria: by identical (simplified) text, otherwise by
 * position. A criterion without a verdict counts as “unclear”.
 */
export function alignCriteria(
  criteria: readonly string[],
  results: readonly DiscoveryCriterionResult[],
): DiscoveryCriterionResult[] {
  const used = new Set<number>();
  // 1. Same (simplified) text
  const matched = criteria.map((criterion) => {
    const index = results.findIndex(
      (result, i) => !used.has(i) && simplifyText(result.criterion) === simplifyText(criterion),
    );
    if (index >= 0) used.add(index);
    return index;
  });
  // 2. Otherwise: the verdict at the same position, or the next one still free
  return criteria.map((criterion, position) => {
    let index = matched[position]!;
    if (index < 0) {
      index = results.findIndex((_, i) => i >= position && !used.has(i));
      if (index < 0) index = results.findIndex((_, i) => !used.has(i));
      if (index >= 0) used.add(index);
    }
    const match = index >= 0 ? results[index] : undefined;
    return match
      ? { ...match, criterion }
      : { criterion, verdict: 'unclear', evidence: 'Non vérifié', sources: [] };
  });
}

export interface FitAggregate {
  score: number;
  yes: number;
  no: number;
  unclear: number;
  /** No criterion contradicted */
  qualifies: boolean;
}

/**
 * Final score: Claude's (0–100), capped at 30 if a criterion is contradicted, and lowered by up to 20% depending on the
 * share of uncertain criteria. A “no” verdict on one criterion is enough for the candidate not to count toward the
 * goal.
 */
export function aggregateFit(
  results: readonly { verdict: DiscoveryVerdict }[],
  modelScore: number,
): FitAggregate {
  const count = (verdict: DiscoveryVerdict) =>
    results.filter((result) => result.verdict === verdict).length;
  const yes = count('yes');
  const no = count('no');
  const unclear = count('unclear');
  const base = Math.min(100, Math.max(0, Number.isFinite(modelScore) ? modelScore : 0));
  const unclearShare = results.length > 0 ? unclear / results.length : 1;
  let score = base * (1 - 0.2 * unclearShare);
  if (no > 0) score = Math.min(score, 30);
  return { score: Math.round(score), yes, no, unclear, qualifies: no === 0 };
}

// --- “Find more”
// ---------------------------------------------------------------------------------------------------------

export interface FoundEntry {
  name: string;
  domain: string | null;
  city: string | null;
}

/**
 * Exclusion list sent to discovery: domains first (the most reliable), then names without a site. Bounded so as not to
 * inflate the prompt; duplicates that still get through are removed by dedupeCandidates.
 */
export function buildExclusionText(found: readonly FoundEntry[], max = 200): string {
  if (found.length === 0) return 'Aucun établissement trouvé pour l’instant.';
  const domains = [...new Set(found.map((entry) => entry.domain).filter((d): d is string => !!d))];
  const namesOnly = found
    .filter((entry) => !entry.domain)
    .map((entry) => (entry.city ? `${entry.name} (${entry.city})` : entry.name));
  const lines = [...domains, ...namesOnly];
  const shown = lines.slice(0, max);
  const rest = lines.length - shown.length;
  return `${shown.map((line) => `- ${line}`).join('\n')}${rest > 0 ? `\n(et ${rest} autres déjà trouvés)` : ''}`;
}

/** Candidates requested from a discovery round: enough to cover the rest despite discards, between 5 and 15 */
export function discoveryBatchSize(remaining: number): number {
  return Math.min(15, Math.max(5, Math.ceil(remaining * 1.5)));
}

// --- Cost
// -------------------------------------------------------------------------------------------------------------

/**
 * Average profile of a call, for the estimate and the reserve before each call. Cautious orders of magnitude (context
 * of pages read included, thinking included): to be recalibrated with the real costs recorded in claude_usage.
 */
export const DISCOVERY_CALL_PROFILE: TokenUsage = {
  inputTokens: 45_000,
  outputTokens: 6_000,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  webSearchRequests: 8,
};
export const VERIFY_CALL_PROFILE: TokenUsage = {
  inputTokens: 22_000,
  outputTokens: 2_500,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  webSearchRequests: 2,
};
export const PLAN_CALL_PROFILE: TokenUsage = {
  inputTokens: 3_000,
  outputTokens: 2_000,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
};
/** New candidates per discovery round, and share of verified candidates that meet all criteria */
export const CANDIDATES_PER_ROUND = 12;
/** Share of verified candidates that are “qualified” (mandatory criteria, checks and score threshold) */
export const QUALIFY_RATE = 0.5;

export function estimateSearchCost(input: {
  target: number;
  discoveryModel: string;
  verifyModel: string;
  /** Claude by default */
  discoveryProvider?: AiProvider;
  verifyProvider?: AiProvider;
  /** Cap applied to the search, in dollars */
  capUsd: number;
  capIsCustom?: boolean;
}): DiscoveryCostEstimate {
  const candidates = Math.ceil(input.target / QUALIFY_RATE);
  const rounds = Math.max(1, Math.ceil(candidates / CANDIDATES_PER_ROUND));
  const usd =
    rounds * costUsd(input.discoveryModel, DISCOVERY_CALL_PROFILE, input.discoveryProvider) +
    candidates * costUsd(input.verifyModel, VERIFY_CALL_PROFILE, input.verifyProvider);
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return {
    lowUsd: round2(usd * 0.6),
    highUsd: round2(usd * 1.4),
    webSearches:
      rounds * (DISCOVERY_CALL_PROFILE.webSearchRequests ?? 0) +
      candidates * (VERIFY_CALL_PROFILE.webSearchRequests ?? 0),
    candidates,
    capUsd: input.capUsd,
    capIsCustom: input.capIsCustom ?? false,
  };
}

/** Estimated average cost of a call, in dollars: reserve kept under the cap before launching it */
export function callReserveUsd(
  model: string,
  profile: TokenUsage,
  provider: AiProvider = 'claude',
): number {
  return costUsd(model, profile, provider);
}

/** Cap applied to a search: its own if set, otherwise the default cap */
export function effectiveCapUsd(searchCapUsd: number | null, defaultCapUsd: number): number {
  return searchCapUsd ?? defaultCapUsd;
}

/**
 * Can one more call be made without exceeding the search cap? We keep the reserve of one average call: the search stops
 * before the cap rather than after.
 */
export function canAfford(spentUsd: number, capUsd: number, nextCallUsd: number): boolean {
  return spentUsd + nextCallUsd <= capUsd;
}
