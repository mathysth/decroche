/**
 * Logique pure de la recherche de prospects : nettoyage du plan, dédoublonnage des candidats, agrégation des
 * critères en score, sources réellement consultées, exclusion pour « Trouver plus », estimation et plafond du coût.
 * Aucune dépendance à la base ni à l'API : testé dans logic.spec.ts.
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

/** Colonnes toujours présentes (en plus des coordonnées : site, téléphone, e-mail, Instagram, ville, Google Maps) */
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

/** Clé d'enrichissement : snake_case ASCII, 40 caractères au plus */
export function enrichmentKey(raw: string): string {
  return simplifyText(raw).replace(/\s+/g, '_').slice(0, 40) || 'colonne';
}

/**
 * Plan propre et borné, qu'il vienne de Claude ou de l'utilisateur : critères dédoublonnés (1 à 8), colonnes par défaut
 * toujours présentes et clés uniques, requêtes dédoublonnées, pays en codes ISO majuscules.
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

// --- Dédoublonnage -----------------------------------------------------------------------------------------------------

export interface CandidateIdentity {
  name: string;
  website?: string | null;
  city?: string | null;
  phone?: string | null;
  country?: string | null;
}

/**
 * Clés d'un candidat : site (domaine, ou facebook.com/page), téléphone (E.164) et nom + ville simplifiés. Deux candidats
 * qui partagent une clé sont le même établissement.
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
 * Sépare les candidats nouveaux des doublons (entre eux et avec les clés déjà connues). `known` est complété avec les clés
 * des nouveaux candidats.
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

// --- Sources -----------------------------------------------------------------------------------------------------------

/** Garde les sources réellement consultées pendant l'appel (URL d'origine, dédoublonnées) ; Claude ne peut pas en inventer */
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
 * Requête qui a fait apparaître le candidat : la première requête dont un résultat est l'une de ses sources (ou une
 * page de son site). null quand il a été vu sur une page lue directement (annuaire ouvert, par exemple).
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

/** Hôte (sans www) d'une URL vue : sert à garder le site d'un candidat seulement si une page de ce site a été vue */
export function seenHosts(seen: ReadonlySet<string>): Set<string> {
  return new Set([...seen].map((url) => url.split('/')[0]!));
}

// --- Critères et score -----------------------------------------------------------------------------------------------

/**
 * Remet les verdicts de Claude dans l'ordre des critères de la recherche : par texte identique (simplifié), sinon par
 * position. Un critère sans verdict vaut « unclear ».
 */
export function alignCriteria(
  criteria: readonly string[],
  results: readonly DiscoveryCriterionResult[],
): DiscoveryCriterionResult[] {
  const used = new Set<number>();
  // 1. Même texte (simplifié)
  const matched = criteria.map((criterion) => {
    const index = results.findIndex(
      (result, i) => !used.has(i) && simplifyText(result.criterion) === simplifyText(criterion),
    );
    if (index >= 0) used.add(index);
    return index;
  });
  // 2. Sinon : le verdict à la même position, ou le suivant encore libre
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
  /** Aucun critère contredit */
  qualifies: boolean;
}

/**
 * Score final : celui de Claude (0–100), plafonné à 30 si un critère est contredit, et diminué de 20 % au plus selon la
 * part de critères incertains. Un verdict « no » sur un critère suffit à ne pas compter le candidat dans l'objectif.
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

// --- « Trouver plus » ----------------------------------------------------------------------------------------------------

export interface FoundEntry {
  name: string;
  domain: string | null;
  city: string | null;
}

/**
 * Liste d'exclusion envoyée à la découverte : les domaines d'abord (les plus fiables), puis les noms sans site. Bornée
 * pour ne pas gonfler le prompt ; les doublons qui passeraient quand même sont écartés par dedupeCandidates.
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

/** Candidats demandés à un tour de découverte : de quoi couvrir le reste malgré les écarts, entre 5 et 15 */
export function discoveryBatchSize(remaining: number): number {
  return Math.min(15, Math.max(5, Math.ceil(remaining * 1.5)));
}

// --- Coût -------------------------------------------------------------------------------------------------------------

/**
 * Profil moyen d'un appel, pour l'estimation et la réserve avant chaque appel. Ordres de grandeur prudents (contexte des
 * pages lues compris, réflexion comprise) : à recaler avec les coûts réels enregistrés dans claude_usage.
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
/** Candidats nouveaux par tour de découverte, et part des candidats vérifiés qui remplissent tous les critères */
export const CANDIDATES_PER_ROUND = 12;
/** Part des candidats vérifiés « qualifiés » (critères obligatoires, contrôles et seuil de score) */
export const QUALIFY_RATE = 0.5;

export function estimateSearchCost(input: {
  target: number;
  discoveryModel: string;
  verifyModel: string;
  /** Claude par défaut */
  discoveryProvider?: AiProvider;
  verifyProvider?: AiProvider;
  /** Plafond appliqué à la recherche, en dollars */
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

/** Coût moyen estimé d'un appel, en dollars : réserve gardée sous le plafond avant de le lancer */
export function callReserveUsd(
  model: string,
  profile: TokenUsage,
  provider: AiProvider = 'claude',
): number {
  return costUsd(model, profile, provider);
}

/** Plafond appliqué à une recherche : le sien s'il est fixé, sinon le plafond par défaut */
export function effectiveCapUsd(searchCapUsd: number | null, defaultCapUsd: number): number {
  return searchCapUsd ?? defaultCapUsd;
}

/**
 * Peut-on lancer un appel de plus sans dépasser le plafond de la recherche ? On garde la réserve d'un appel moyen : la
 * recherche s'arrête avant le plafond plutôt qu'après.
 */
export function canAfford(spentUsd: number, capUsd: number, nextCallUsd: number): boolean {
  return spentUsd + nextCallUsd <= capUsd;
}
