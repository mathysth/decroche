/**
 * Lead search from a prompt, Exa Websets style:
 *
 * 1. plan: the prompt becomes a business type, area, verifiable criteria, columns and queries (editable);
 * 2. discovery: Claude (DISCOVERY_MODEL) searches the web broadly and returns a batch of candidates;
 * 3. verification: for each candidate, Claude (DISCOVERY_VERIFY_MODEL) judges each criterion (yes / no / uncertain,
 *    with evidence and sources), fills in the contact details and columns, and gives a score;
 * 4. manual validation: “Keep” creates a lead in the pipeline and starts collecting from its site.
 *
 * Already known candidates (existing leads) or ones in “Do not contact” are marked duplicate / blocked and are not
 * verified. Rounds follow one another until the goal, the search cap or the monthly budget is reached.
 */
import {
  assertBudgetAvailable,
  BadRequestError,
  basePrompt,
  BudgetExceededError,
  currentSettings,
  describeRule,
  emit,
  type DncRule,
  dncRules,
  findDuplicate,
  FOLLOWED_BY_TEAM,
  formatMoney,
  identifiersOf,
  importRows,
  isLuhnValid,
  type KnownLead,
  runHook,
  knownLeadPlaces,
  knownLeads,
  matchDoNotContact,
  modelFor,
  normalizeEmail,
  normalizeSiret,
  normalizeUrl,
  NotFoundError,
  providerAvailability,
  providerLabel,
  safeInstagram,
  safeUrl,
  searchCostByProvider,
  seenUrlSet,
  simplifyText,
  siteKey,
  StateError,
  structuredCall,
  systemPrompt,
  TaskQueue,
  transaction,
  updateLead,
  wasSeen,
  webAgentCall,
} from '../../../../sdk/server.js';
import type {
  DiscoveryAcceptReport,
  DiscoveryCriterionResult,
  DiscoveryEnrichmentValue,
  DiscoveryItem,
  DiscoveryPlan,
  DiscoverySearchDetail,
  RejectReasonInput,
} from '../../shared/types.js';
import { MAX_PROMPT, MIN_PROMPT, type ImprovedRequest } from '../../shared/request.js';
import {
  getItems,
  getSearchRow,
  insertItem,
  insertSearch,
  isQualified,
  itemsToVerify,
  listItems,
  mandatoryLabels,
  searchPlan,
  toSearchSummary,
  updateItem,
  updateSearch,
  updateSearchPlan,
  deleteSearch,
  searchReplays,
  toSearchLink,
  rejectedElsewhere,
  MANUAL_SOURCE,
} from '../db/searches.js';
import { runChecks } from '../qualification/checks.js';
import { checkPhoneNumber, emailSyntax } from '../qualification/rules.js';
import { duplicateVisibility } from './access.js';
import { searchModels } from './models.js';
import { otherProvider, type SearchModelMode } from '../../shared/search-models.js';
import { IMPROVE_REQUEST_SYSTEM } from './prompts.js';
import {
  aggregateFit,
  alignCriteria,
  buildExclusionText,
  callReserveUsd,
  canAfford,
  candidateKeys,
  clampTarget,
  dedupeCandidates,
  DISCOVERY_CALL_PROFILE,
  discoveryBatchSize,
  effectiveCapUsd,
  estimateSearchCost,
  findOriginQuery,
  keepSeenSources,
  normalizePlan,
  seenHosts,
  VERIFY_CALL_PROFILE,
} from './logic.js';
import {
  CandidatesSchema,
  ImprovedRequestSchema,
  planOutputSchema,
  SUBMIT_CANDIDATES_TOOL,
  submitVerificationTool,
  VerificationSchema,
  type DiscoveredCandidate,
  type Verification,
} from './schemas.js';
import { fillPool, insertFromPool, searchSelection } from '../sources/index.js';
import { keepOpenData, openDataPrompt } from '../sources/logic.js';
import { sourceName } from '../sources/registry.js';
import {
  learningSuggestion,
  recordRejection,
  rulesOutdated,
  rulesSnapshot,
  withdrawFeedback,
} from '../learning/index.js';
import { parseRulesSnapshot, withLearnedRules } from '../learning/logic.js';

/** Verifications run in parallel during a search */
const VERIFY_CONCURRENCY = 3;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** One search at a time, alongside the collection queue (which keeps its two slots for sites) */
export const discoveryQueue = new TaskQueue(1, (key, error) => {
  const id = Number(key.split(':')[1]);
  if (!Number.isFinite(id)) return;
  try {
    updateSearch(id, { status: 'error', progress: null, error: errorText(error) });
    emit('find.finished', { data: { searchId: id } });
  } catch {
    // search deleted in the meantime
  }
});

// --- Reading --------------------------------------------------------------------------------------------------------

/** Learned instructions frozen on the search: the same for all its calls, so the prompt cache stays stable */
function searchRules(row: { rules_json: string | null }) {
  return parseRulesSnapshot(row.rules_json);
}

export function searchDetail(id: number): DiscoverySearchDetail {
  const row = getSearchRow(id);
  const items = listItems(id);
  const learnedRules = searchRules(row);
  return {
    ...toSearchSummary(row, items),
    plan: searchPlan(row),
    mandatoryCriteria: mandatoryLabels(searchPlan(row).geography),
    qualificationThreshold: currentSettings().qualificationThreshold,
    queriesRun: JSON.parse(row.queries_run_json || '[]') as string[],
    rounds: row.rounds,
    replayOfSearch: originalOf(row),
    replays: searchReplays(id),
    costByProvider: searchCostByProvider(id),
    estimate: estimateSearchCost({
      target: row.target_count,
      discoveryModel: row.model,
      verifyModel: row.verify_model,
      discoveryProvider: row.provider,
      verifyProvider: row.verify_provider,
      capUsd: effectiveCapUsd(row.max_usd, currentSettings().discoveryMaxUsdPerSearch),
      capIsCustom: row.max_usd !== null,
    }),
    learnedRules,
    learnedRulesOutdated: rulesOutdated(learnedRules),
    learningSuggestion: learningSuggestion(),
    items,
  };
}

/** Original search of a replayed search; null if it has been deleted since */
function originalOf(row: { replay_of: number | null }) {
  if (row.replay_of === null) return null;
  try {
    return toSearchLink(getSearchRow(row.replay_of));
  } catch {
    return null;
  }
}

// --- 1. Plan --------------------------------------------------------------------------------------------------------

/**
 * Creates the search and prepares its plan. `mode` chooses the models: per-task settings, or Claude / OpenAI for the
 * plan, discovery and verification of this search only.
 */
export async function planSearch(
  prompt: string,
  targetCount: number,
  mode: SearchModelMode = 'settings',
): Promise<number> {
  const target = clampTarget(targetCount);
  const empty: DiscoveryPlan = {
    entityType: 'both',
    geography: '',
    countries: [],
    criteria: [],
    enrichments: [],
    searchQueries: [],
  };
  // Provider and model of each stage, frozen on the search when it is created
  const models = searchModels(mode);
  const planner = models.discoveryPlan;
  const discovery = models.discoverySearch;
  const verification = models.verification;
  // Learned instructions frozen from the plan on, then reused by discovery and verification
  const rules = rulesSnapshot();
  const id = insertSearch({
    prompt,
    plan: normalizePlan(empty),
    targetCount: target,
    model: discovery.model,
    verifyModel: verification.model,
    provider: discovery.provider,
    verifyProvider: verification.provider,
    rules,
  });
  try {
    const { data } = await structuredCall({
      provider: planner.provider,
      model: planner.model,
      system: withLearnedRules(systemPrompt('search_plan'), parseRulesSnapshot(rules.json)),
      user: `Demande : ${prompt}\nObjectif : ${target} prospects`,
      schema: planOutputSchema(),
      leadId: null,
      searchId: id,
      purpose: 'recherche : plan',
      maxTokens: 16_000,
    });
    const plan = normalizePlan(data);
    if (plan.criteria.length === 0) plan.criteria.push(prompt.slice(0, 200));
    updateSearchPlan(id, plan, target);
    return id;
  } catch (error) {
    deleteSearch(id);
    throw error;
  }
}

/** “Improve”: cleans up the request before the plan. Nothing is saved, the interface replaces it. */
export async function improveRequest(prompt: string): Promise<ImprovedRequest> {
  const { data } = await structuredCall({
    ...modelFor('writing'),
    system: basePrompt('improve_request', IMPROVE_REQUEST_SYSTEM, 'en'),
    user: `<request>\n${prompt}\n</request>`,
    schema: ImprovedRequestSchema,
    leadId: null,
    purpose: 'recherche : demande',
    maxTokens: 4000,
  });
  const text = data.prompt.trim();
  if (text.length < MIN_PROMPT || text.length > MAX_PROMPT)
    throw new BadRequestError(
      'La proposition est vide ou trop longue. Précise ou raccourcis ta demande.',
    );
  const missing = data.missing.map((detail) => detail.trim()).filter(Boolean);
  return { prompt: text, missing: missing.slice(0, 3) };
}

export const isActive = (status: string) => status === 'queued' || status === 'running';

/**
 * “Replay with the other provider”: a new search to launch, with the same request, goal, cap, sources and plan (without
 * calling the planner again, for a fair comparison). The models are the other provider's (the task setting if it is
 * from that provider, otherwise the recommended model). As after a plan, it waits for you to launch it.
 */
export function copySearchPlan(id: number): number {
  const row = getSearchRow(id);
  if (isActive(row.status))
    throw new StateError('Recherche en cours : attends qu’elle se termine.');
  return insertSearch({
    prompt: row.prompt,
    plan: searchPlan(row),
    targetCount: row.target_count,
    model: row.model,
    verifyModel: row.verify_model,
    provider: row.provider,
    verifyProvider: row.verify_provider,
    copyOf: { id: row.id, maxUsd: row.max_usd, journey: row.journey ?? 'call_first' },
    rules: row.rules_json ? { json: row.rules_json, hash: row.rules_hash ?? '' } : undefined,
  });
}

export function replaySearch(id: number): number {
  const row = getSearchRow(id);
  if (row.status === 'draft')
    throw new StateError('Lance d’abord cette recherche : on rejoue une recherche terminée.');
  if (isActive(row.status))
    throw new StateError('Recherche en cours : attends qu’elle se termine pour la rejouer.');
  const provider = otherProvider(row.provider);
  if (!providerAvailability()[provider])
    throw new StateError(`${providerLabel(provider)} n’est pas branché : ajoute d’abord ta clé.`);
  const models = searchModels(provider);
  return insertSearch({
    prompt: row.prompt,
    plan: searchPlan(row),
    targetCount: row.target_count,
    model: models.discoverySearch.model,
    verifyModel: models.verification.model,
    provider: models.discoverySearch.provider,
    verifyProvider: models.verification.provider,
    replayOf: { id: row.id, maxUsd: row.max_usd },
    // Fair comparison: same instructions as the original search
    rules: row.rules_json ? { json: row.rules_json, hash: row.rules_hash ?? '' } : undefined,
  });
}

/**
 * “Apply the current instructions”: replaces the instructions frozen on the search with the active ones. Not while it
 * is running (its ongoing calls keep theirs).
 */
export function refreshSearchRules(id: number): void {
  const row = getSearchRow(id);
  if (isActive(row.status) || discoveryQueue.has(`search:${id}`))
    throw new StateError('Recherche en cours : attends qu’elle se termine.');
  const rules = rulesSnapshot();
  updateSearch(id, { rules_json: rules.json, rules_hash: rules.hash });
}

export function editPlan(id: number, plan: DiscoveryPlan, targetCount: number): void {
  const row = getSearchRow(id);
  if (isActive(row.status))
    throw new StateError('Recherche en cours : arrête-la avant de modifier le plan.');
  const normalized = normalizePlan({ ...plan, terms: plan.terms ?? searchPlan(row).terms });
  if (normalized.criteria.length === 0) throw new StateError('Garde au moins un critère.');
  updateSearchPlan(id, normalized, clampTarget(targetCount));
}

// --- Launch, “Find more”, stop -------------------------------------------------------------------------------------

/** Launches the search (draft) or continues it with `more` extra results (“Find more”) */
export function launchSearch(id: number, more: number | null): void {
  const row = getSearchRow(id);
  if (isActive(row.status) || discoveryQueue.has(`search:${id}`))
    throw new StateError('Cette recherche tourne déjà.');
  if (more !== null) {
    const qualified = listItems(id).filter(isQualified).length;
    updateSearch(id, { target_count: clampTarget(qualified + more) });
  }
  updateSearch(id, {
    status: 'queued',
    progress: 'En attente',
    error: null,
    stop_requested: 0,
  });
  discoveryQueue.push(`search:${id}`, async () => {
    await runSearch(id);
    emit('find.finished', { data: { searchId: id } });
  });
}

/**
 * A search's own cap, in dollars (null = default cap). Can be changed at any time, even during the search: guard()
 * rereads the row before each call.
 */
export function setSearchCap(id: number, maxUsd: number | null): void {
  getSearchRow(id);
  updateSearch(id, { max_usd: maxUsd });
}

export function requestStop(id: number): void {
  const row = getSearchRow(id);
  if (!isActive(row.status)) return;
  updateSearch(id, { stop_requested: 1, progress: 'Arrêt demandé…' });
}

// --- 2 and 3. Discovery and verification ----------------------------------------------------------------------------

/** Clean stop: on request, or cap / budget reached */
class StopSearch extends Error {
  constructor(
    readonly status: 'stopped' | 'stopped_budget',
    message: string,
  ) {
    super(message);
  }
}

/**
 * Checked before each request to Claude: stop requested, monthly budget, search cap (reserve included). The row and the
 * settings are reread on each call: a cap changed during the search applies right away.
 */
function guard(searchId: number, reserveUsd: number): () => void {
  return () => {
    const row = getSearchRow(searchId);
    if (row.stop_requested) throw new StopSearch('stopped', 'Recherche arrêtée à ta demande.');
    try {
      assertBudgetAvailable();
    } catch (error) {
      if (error instanceof BudgetExceededError)
        throw new StopSearch('stopped_budget', error.message);
      throw error;
    }
    const settings = currentSettings();
    const cap = effectiveCapUsd(row.max_usd, settings.discoveryMaxUsdPerSearch);
    if (!canAfford(row.cost_usd, cap, reserveUsd)) {
      throw new StopSearch(
        'stopped_budget',
        `Plafond de la recherche atteint (${formatMoney(row.cost_usd, settings)} dépensés sur ${formatMoney(cap, settings)}). ` +
          'Relève le plafond de cette recherche sur sa page, puis relance-la.',
      );
    }
  };
}

interface Context {
  known: KnownLead[];
  rules: DncRule[];
  /**
   * Keys (site, phone, name + city) of businesses already decided on, with the displayed reason: leads (even under
   * another site) and candidates discarded in another search. A deleted lead is no longer there.
   */
  settled: Map<string, string>;
  /** Already known businesses, for the exclusion list given to Claude */
  excluded: { name: string; domain: string | null; city: string | null }[];
  /** Clients and searches that the owner of this search is allowed to recognize */
  visible: ReturnType<typeof duplicateVisibility>;
}

/** Name + city key, only if the city is known: the same name in two cities can be two businesses */
function placeKey(name: string | null, city: string | null): string | null {
  const simpleName = simplifyText(name);
  const simpleCity = simplifyText(city);
  return simpleName && simpleCity ? `name:${simpleName}|${simpleCity}` : null;
}

const strongKeys = (keys: string[]) => keys.filter((key) => !/^name:.*\|$/.test(key));

function context(searchId: number): Context {
  const settled = new Map<string, string>();
  const excluded: Context['excluded'] = [];
  const visible = duplicateVisibility(searchId);
  for (const lead of knownLeadPlaces()) {
    const reason = visible.lead(lead.id)
      ? `Déjà dans tes clients (n° ${lead.id}${lead.name ? `, ${lead.name}` : ''})`
      : FOLLOWED_BY_TEAM;
    if (lead.siteKey) settled.set(`site:${lead.siteKey}`, reason);
    const key = placeKey(lead.name, lead.city);
    if (key) settled.set(key, reason);
    if (lead.name || lead.siteKey)
      excluded.push({ name: lead.name ?? lead.siteKey!, domain: lead.siteKey, city: lead.city });
  }
  for (const item of rejectedElsewhere(searchId)) {
    const reason = visible.search(item.searchId)
      ? `Déjà écarté dans une autre recherche (« ${item.name} »)`
      : 'Déjà écarté dans une autre recherche';
    for (const key of strongKeys(candidateKeys(item)))
      if (!settled.has(key)) settled.set(key, reason);
    excluded.push({ name: item.name, domain: item.domain, city: item.city });
  }
  return { known: knownLeads(), rules: dncRules(), settled, excluded, visible };
}

/** Duplicate of an existing lead or blocked contact? */
function classify(
  identity: {
    name: string;
    website: string | null;
    city: string | null;
    phone: string | null;
    email: string | null;
    country: string | null;
  },
  ctx: Context,
): { status: 'pending' | 'duplicate' | 'blocked'; reason: string | null } {
  const ids = identifiersOf({
    websites: [identity.website],
    emails: [identity.email],
    phones: [identity.phone],
    country: identity.country,
  });
  const blocked = matchDoNotContact(ids, ctx.rules);
  if (blocked.length > 0)
    return {
      status: 'blocked',
      reason: `Ne plus contacter : ${blocked.map(describeRule).join(', ')}`,
    };
  const duplicate = findDuplicate(ids, ctx.known);
  if (duplicate)
    return {
      status: 'duplicate',
      reason: ctx.visible.lead(duplicate.lead.id)
        ? `Déjà dans tes clients (n° ${duplicate.lead.id}, ${duplicate.reason})`
        : FOLLOWED_BY_TEAM,
    };
  for (const key of strongKeys(candidateKeys(identity))) {
    const reason = ctx.settled.get(key);
    if (reason) return { status: 'duplicate', reason };
  }
  return { status: 'pending', reason: null };
}

const countryCode = (value: string | null | undefined): string | null => {
  const code = (value ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
};

async function discoverRound(searchId: number, round: number, wanted: number): Promise<number> {
  const row = getSearchRow(searchId);
  const plan = searchPlan(row);
  const items = listItems(searchId);
  const ctx = context(searchId);
  // Those from this search first, then businesses already decided on elsewhere
  const exclusion = buildExclusionText(
    [
      ...items.map((item) => ({ name: item.name, domain: item.domain, city: item.city })),
      ...ctx.excluded,
    ],
    300,
  );
  const user = [
    `Demande : ${row.prompt}`,
    `Type d'établissement : ${plan.entityType}`,
    `Zone : ${plan.geography || 'non précisée'}${plan.countries.length ? ` (${plan.countries.join(', ')})` : ''}`,
    `Critères (la vérification détaillée viendra ensuite) :\n${plan.criteria.map((c) => `- ${c}`).join('\n')}`,
    `Requêtes prévues :\n${plan.searchQueries.map((q) => `- ${q}`).join('\n')}`,
    round > 1
      ? 'Ces requêtes ont déjà servi aux tours précédents : varie (autres quartiers, villes voisines, annuaires, autres langues).'
      : '',
    `Trouve jusqu'à ${wanted} nouveaux établissements.`,
    `Déjà trouvés, à exclure :\n${exclusion}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const { data, seenUrls, queries } = await webAgentCall({
    provider: row.provider,
    model: row.model,
    system: withLearnedRules(systemPrompt('discovery'), searchRules(row)),
    user,
    effort: 'medium',
    webSearch: { maxUses: 10, country: plan.countries.length === 1 ? plan.countries[0] : null },
    webFetch: { maxUses: 5, maxContentTokens: 8_000 },
    submitTool: SUBMIT_CANDIDATES_TOOL,
    parse: (input) => CandidatesSchema.parse(input),
    searchId,
    purpose: 'recherche : découverte',
    beforeRequest: guard(searchId, callReserveUsd(row.model, DISCOVERY_CALL_PROFILE, row.provider)),
  });

  // Queries actually run: kept for the search history (“Sources” in the interface)
  const previous = JSON.parse(getSearchRow(searchId).queries_run_json || '[]') as string[];
  updateSearch(searchId, {
    queries_run_json: JSON.stringify(
      [...previous, ...queries.map((entry) => entry.query)].slice(-300),
    ),
  });

  // A candidate must have been seen on at least one consulted page: Claude cannot invent one
  const seen = seenUrlSet(seenUrls);
  const hosts = seenHosts(seen);
  const grounded = data.candidates
    .map((candidate: DiscoveredCandidate) => {
      const website = normalizeUrl(candidate.website);
      const sources = keepSeenSources(candidate.sourceUrls, seen);
      const websiteSeen =
        website !== null && hosts.has(new URL(website).hostname.replace(/^www\./, ''));
      if (sources.length === 0 && !websiteSeen) return null;
      return {
        name: candidate.name.trim(),
        website,
        city: candidate.city?.trim() || null,
        country: countryCode(candidate.country),
        sources: websiteSeen && website ? [...new Set([...sources, website])] : sources,
        firstSources: sources,
        note: candidate.whyRelevant.trim() || null,
      };
    })
    .filter((candidate) => candidate !== null);

  const keys = new Set(items.flatMap((item) => candidateKeys(item)));
  const { fresh } = dedupeCandidates(grounded, keys);
  for (const candidate of fresh) {
    const { status, reason } = classify(
      {
        name: candidate.name,
        website: candidate.website,
        city: candidate.city,
        phone: null,
        email: null,
        country: candidate.country,
      },
      ctx,
    );
    insertItem({
      searchId,
      name: candidate.name,
      website: candidate.website,
      domain: siteKey(candidate.website),
      city: candidate.city,
      country: candidate.country,
      discoveryNote: candidate.note,
      sources: candidate.sources,
      foundVia: {
        query: findOriginQuery(candidate.sources, candidate.website, queries),
        sources: candidate.firstSources.length ? candidate.firstSources : candidate.sources,
        round,
      },
      status,
      statusReason: reason,
    });
  }
  return fresh.length;
}

function verificationPrompt(item: DiscoveryItem, plan: DiscoveryPlan, prompt: string): string {
  const mandatory = mandatoryLabels(plan.geography);
  return [
    `Recherche : ${prompt}`,
    `Établissement : ${item.name}`,
    `Site : ${item.website ?? 'inconnu (cherche-le)'}`,
    `Ville : ${item.city ?? 'inconnue'}${item.country ? `, ${item.country}` : ''}`,
    item.sources.length ? `Vu sur :\n${item.sources.map((s) => `- ${s}`).join('\n')}` : '',
    item.discoveryNote ? `Note de la découverte : ${item.discoveryNote}` : '',
    openDataPrompt(item),
    `Critères obligatoires, à rendre en premier :\n${mandatory.map((c, i) => `M${i + 1}. ${c}`).join('\n')}`,
    `Zone demandée : ${plan.geography || 'libre (M3 vaut « yes »)'}`,
    `Critères de la recherche, à rendre ensuite dans cet ordre et avec ce texte :\n${plan.criteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
    `Colonnes à remplir (clé : ce qu'il faut trouver) :\n${plan.enrichments.map((e) => `- ${e.key} : ${e.label}. ${e.description}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Applies a verification: only data sourced from a seen page is kept */
export function applyVerification(
  item: DiscoveryItem,
  plan: DiscoveryPlan,
  result: Verification,
  seenUrls: readonly string[],
  fetchedUrls: readonly string[] = [],
): Parameters<typeof updateItem>[1] {
  const seen = seenUrlSet([...seenUrls, ...item.sources]);
  const hosts = seenHosts(seen);
  const contactSources: Record<string, string | null> = {};
  const sourced = (field: keyof Verification['contact']): string | null => {
    const { value, source } = result.contact[field];
    if (!value?.trim() || !wasSeen(source, seen)) {
      contactSources[field] = null;
      return null;
    }
    contactSources[field] = normalizeUrl(source);
    return value.trim();
  };

  const foundWebsite = normalizeUrl(result.contact.website.value);
  const websiteOk =
    foundWebsite !== null &&
    (wasSeen(result.contact.website.source, seen) ||
      hosts.has(new URL(foundWebsite).hostname.replace(/^www\./, '')));
  const website = websiteOk ? foundWebsite : item.website;
  contactSources.website = websiteOk ? normalizeUrl(result.contact.website.source) : null;

  // Mandatory criteria first, then the search's own: aligned together, then separated
  const mandatoryList = mandatoryLabels(plan.geography);
  const aligned: DiscoveryCriterionResult[] = alignCriteria(
    [...mandatoryList, ...plan.criteria],
    result.criteria.map((criterion) => ({
      ...criterion,
      sources: keepSeenSources(criterion.sources, seen),
    })),
  );
  const mandatory = aligned.slice(0, mandatoryList.length);
  const criteria = aligned.slice(mandatoryList.length);
  const enrichments: Record<string, DiscoveryEnrichmentValue> = {};
  for (const enrichment of plan.enrichments) {
    const found = result.enrichments.find((entry) => entry.key === enrichment.key);
    enrichments[enrichment.key] = {
      value: found?.value?.trim() || null,
      sources: found ? keepSeenSources(found.sources, seen) : [],
    };
  }
  const fit = aggregateFit(aligned, result.fitScore);
  const allSources = [
    ...item.sources,
    ...aligned.flatMap((criterion) => criterion.sources),
    ...Object.values(enrichments).flatMap((value) => value.sources),
    ...Object.values(contactSources).filter((value): value is string => !!value),
  ];
  const email = sourced('email');
  const siret = normalizeSiret(sourced('siret'));
  return {
    website,
    domain: siteKey(website),
    city: result.contact.city.value?.trim() || item.city,
    country: countryCode(result.contact.country.value) ?? item.country,
    phone: sourced('phone'),
    email: email ? normalizeEmail(email) : null,
    instagram: safeInstagram(sourced('instagram')),
    google_maps_url: safeUrl(sourced('googleMapsUrl')),
    entity_type: result.entityType,
    criteria_json: JSON.stringify(criteria),
    mandatory_json: JSON.stringify(mandatory),
    siret: siret && isLuhnValid(siret) ? siret : null,
    pages_read_json: JSON.stringify(
      fetchedUrls.map((url) => normalizeUrl(url)).filter((url): url is string => url !== null),
    ),
    enrichments_json: JSON.stringify(enrichments),
    contact_sources_json: JSON.stringify(contactSources),
    fit_score: fit.score,
    fit_reason: result.fitReason.trim() || null,
    sources_json: JSON.stringify([...new Set(allSources)]),
    verify_state: 'done',
    verify_error: null,
  };
}

async function verifyItem(searchId: number, item: DiscoveryItem): Promise<void> {
  const row = getSearchRow(searchId);
  const plan = searchPlan(row);
  updateItem(item.id, { verify_state: 'running', verify_error: null });
  let update: Parameters<typeof updateItem>[1];
  try {
    const { data, seenUrls, fetchedUrls } = await webAgentCall({
      provider: row.verify_provider,
      model: row.verify_model,
      system: withLearnedRules(systemPrompt('verification'), searchRules(row)),
      user: verificationPrompt(item, plan, row.prompt),
      effort: 'medium',
      webSearch: { maxUses: 3, country: item.country },
      webFetch: { maxUses: 5, maxContentTokens: 6_000 },
      submitTool: submitVerificationTool(),
      parse: (input) => VerificationSchema.parse(input),
      searchId,
      purpose: 'recherche : vérification',
      beforeRequest: guard(
        searchId,
        callReserveUsd(row.verify_model, VERIFY_CALL_PROFILE, row.verify_provider),
      ),
    });
    update = applyVerification(item, plan, data, seenUrls, fetchedUrls);
    // Data from open sources that Claude could not source: kept, with the record as the source
    if (item.origins.length > 0) {
      const kept = keepOpenData(item, update);
      Object.assign(update, kept.values, {
        contact_sources_json: JSON.stringify(kept.contactSources),
        field_sources_json: JSON.stringify(kept.fieldSources),
      });
      if (kept.values.website) update.domain = siteKey(kept.values.website);
    }
    // A contact added by hand wins over the AI's
    if (item.manualFields.length > 0) {
      const sources = JSON.parse(update.contact_sources_json ?? '{}') as Record<string, unknown>;
      for (const field of item.manualFields) {
        update[field] = item[field];
        sources[field] = MANUAL_SOURCE;
      }
      update.contact_sources_json = JSON.stringify(sources);
    }
  } catch (error) {
    // Stop: the candidate remains to be verified (“Find more” or a rerun will pick it up)
    updateItem(item.id, {
      verify_state: error instanceof StopSearch ? 'queued' : 'error',
      verify_error: error instanceof StopSearch ? null : errorText(error),
    });
    throw error;
  }

  // New contact details: duplicate of a lead, blocked contact, or same business as another candidate
  const ctx = context(searchId);
  const { status, reason } = classify(
    {
      name: update.name ?? item.name,
      website: update.website ?? null,
      city: update.city ?? item.city,
      phone: update.phone ?? null,
      email: update.email ?? null,
      country: update.country ?? null,
    },
    ctx,
  );
  let finalStatus: DiscoveryItem['status'] = status;
  let finalReason = reason;
  if (status === 'pending') {
    const others = listItems(searchId).filter(
      (other) => other.id !== item.id && other.status !== 'duplicate',
    );
    const keys = new Set(
      candidateKeys({
        name: update.name ?? item.name,
        website: update.website ?? null,
        city: update.city ?? null,
        phone: update.phone ?? null,
        country: update.country ?? null,
      }),
    );
    const twin = others.find((other) => candidateKeys(other).some((key) => keys.has(key)));
    if (twin && twin.id < item.id) {
      finalStatus = 'duplicate';
      finalReason = `Même établissement que « ${twin.name} » dans cette recherche`;
    }
  }
  // Automatic checks (site, company, contact details), only for a candidate still to be decided
  if (finalStatus === 'pending' && item.status === 'pending') {
    const checks = await runChecks({
      name: update.name ?? item.name,
      website: update.website ?? null,
      city: update.city ?? null,
      country: update.country ?? (plan.countries.length === 1 ? plan.countries[0]! : null),
      phone: update.phone ?? null,
      email: update.email ?? null,
      siret: update.siret ?? null,
    });
    update.checks_json = JSON.stringify(checks);
  }
  updateItem(item.id, {
    ...update,
    status: item.status === 'pending' ? finalStatus : item.status,
    status_reason: item.status === 'pending' ? finalReason : item.statusReason,
  });
}

/**
 * Reruns the automatic checks (free: site, register, DNS) on already verified candidates, for example those verified
 * before or after a site was corrected. No call to Claude.
 */
export async function recheckItems(ids: readonly number[]): Promise<number> {
  let checked = 0;
  for (const item of getItems(ids)) {
    if (item.verifyState !== 'done' || item.criteria.length === 0) continue;
    const plan = searchPlan(getSearchRow(item.searchId));
    const checks = await runChecks({
      name: item.name,
      website: item.website,
      city: item.city,
      country: item.country ?? (plan.countries.length === 1 ? plan.countries[0]! : null),
      phone: item.phone,
      email: item.email,
      siret: item.siret,
    });
    updateItem(item.id, { checks_json: JSON.stringify(checks) });
    checked += 1;
  }
  return checked;
}

/** Phone number or email found by hand during review; the checks are redone, no call to Claude */
export async function setItemContact(
  id: number,
  input: { phone?: string | null; email?: string | null },
): Promise<void> {
  const [item] = getItems([id]);
  if (!item) throw new NotFoundError('Candidat introuvable');
  if (item.status !== 'pending')
    throw new StateError('Ce candidat est déjà trié : son contact ne se change plus ici.');
  const update: Parameters<typeof updateItem>[1] = {};
  const manual: Record<string, string> = {};
  if (input.phone) {
    const plan = searchPlan(getSearchRow(item.searchId));
    const check = checkPhoneNumber(
      input.phone,
      item.country ?? (plan.countries.length === 1 ? plan.countries[0]! : null),
    );
    if (check.status !== 'valid')
      throw new StateError(`Téléphone invalide : ${check.detail ?? 'format illisible'}.`);
    update.phone = check.e164;
    manual.phone = MANUAL_SOURCE;
  }
  if (input.email) {
    const parsed = emailSyntax(input.email);
    if (!parsed) throw new StateError('Adresse e-mail mal formée.');
    update.email = parsed.email;
    manual.email = MANUAL_SOURCE;
  }
  const fieldSources = Object.fromEntries(
    Object.entries(item.fieldSources).filter(([field]) => !(field in manual)),
  );
  const kept = Object.fromEntries(item.manualFields.map((field) => [field, MANUAL_SOURCE]));
  updateItem(id, {
    ...update,
    contact_sources_json: JSON.stringify({ ...item.contactSources, ...kept, ...manual }),
    field_sources_json: JSON.stringify(fieldSources),
  });
  await recheckItems([id]);
}

/** Verifies candidates, a few at a time; stops cleanly at the first stop (request or cap) */
async function verifyAll(searchId: number, items: DiscoveryItem[], label: string): Promise<void> {
  let next = 0;
  let done = 0;
  let stop: StopSearch | null = null;
  const progress = () =>
    updateSearch(searchId, { progress: `${label} : vérification ${done} / ${items.length}` });
  progress();
  const worker = async (): Promise<void> => {
    while (!stop && next < items.length) {
      const item = items[next]!;
      next += 1;
      try {
        await verifyItem(searchId, item);
      } catch (error) {
        if (error instanceof StopSearch) stop = error;
        // Other error: the candidate is marked in error, we carry on with the next ones
      }
      done += 1;
      progress();
    }
  };
  await Promise.all(Array.from({ length: VERIFY_CONCURRENCY }, () => worker()));
  if (stop) throw stop;
}

const qualifiedCount = (searchId: number) => listItems(searchId).filter(isQualified).length;

/** Candidate from the free sources pool → search candidate */
function insertPoolCandidate(searchId: number, round: number) {
  return (
    candidate: {
      name: string;
      website: string | null;
      city: string | null;
      country: string | null;
    },
    note: string,
    sources: string[],
  ): number =>
    insertItem({
      searchId,
      name: candidate.name,
      website: candidate.website,
      domain: siteKey(candidate.website),
      city: candidate.city,
      country: candidate.country,
      discoveryNote: note,
      sources,
      foundVia: { query: null, sources, round },
      status: 'pending',
      statusReason: null,
    });
}

async function runSearch(searchId: number): Promise<void> {
  updateSearch(searchId, { status: 'running', error: null });
  try {
    // Candidates left waiting by a stop or an interruption
    const leftovers = itemsToVerify(searchId);
    if (leftovers.length > 0) await verifyAll(searchId, leftovers, 'Reprise');

    // Free sources: pool of candidates at €0, poured in before Claude's web search
    const selection = searchSelection(searchId);
    await fillPool({
      searchId,
      plan: searchPlan(getSearchRow(searchId)),
      checkStop: () => {
        if (getSearchRow(searchId).stop_requested)
          throw new StopSearch('stopped', 'Recherche arrêtée à ta demande.');
      },
      progress: (text) => updateSearch(searchId, { progress: text }),
    });

    const startRound = getSearchRow(searchId).rounds;
    const target = getSearchRow(searchId).target_count;
    const maxRounds = Math.ceil(target / 6) + 2;
    let emptyRounds = 0;
    for (let i = 1; i <= maxRounds && emptyRounds < 2; i += 1) {
      const qualified = qualifiedCount(searchId);
      if (qualified >= target) break;
      const round = startRound + i;
      updateSearch(searchId, {
        progress: `Tour ${round} : recherche de candidats (${qualified} / ${target} trouvés)`,
      });
      const wanted = discoveryBatchSize(target - qualified);
      const fromPool = await insertFromPool(searchId, wanted, {
        insert: insertPoolCandidate(searchId, round),
      });
      const fromWeb =
        fromPool < wanted && selection.sources.claude
          ? await discoverRound(searchId, round, wanted - fromPool)
          : 0;
      const added = fromPool + fromWeb;
      updateSearch(searchId, { rounds: round });
      emptyRounds = added === 0 ? emptyRounds + 1 : 0;
      const toVerify = itemsToVerify(searchId);
      if (toVerify.length > 0) await verifyAll(searchId, toVerify, `Tour ${round}`);
    }
    const qualified = qualifiedCount(searchId);
    updateSearch(searchId, {
      status: 'done',
      progress:
        qualified >= target
          ? null
          : `Objectif non atteint : ${qualified} sur ${target} (plus de nouveaux candidats). Essaie « En trouver d’autres » ou élargis la zone.`,
    });
  } catch (error) {
    if (error instanceof StopSearch) {
      updateSearch(searchId, {
        status: error.status,
        progress: null,
        error: error.message,
        stop_requested: 0,
      });
      return;
    }
    throw error;
  }
}

/**
 * “Verify again”: puts Claude's verification of the chosen candidates back in the queue (or, without a list, of all
 * those in error), without looking for new candidates. Only candidates still to be decided are picked up. Returns their
 * number.
 */
export function reverifyItems(searchId: number, ids: readonly number[] | null): number {
  const row = getSearchRow(searchId);
  if (isActive(row.status) || discoveryQueue.has(`search:${searchId}`))
    throw new StateError('Cette recherche tourne déjà.');
  const wanted = ids ? new Set(ids) : null;
  // The search is not running: a candidate “waiting” or “in progress” was cut off (stop, restart) and is picked up
  // again
  const unfinished = (state: string) =>
    state === 'error' || state === 'queued' || state === 'running';
  const targets = listItems(searchId).filter(
    (item) =>
      item.status === 'pending' && (wanted ? wanted.has(item.id) : unfinished(item.verifyState)),
  );
  if (targets.length === 0) return 0;
  for (const item of targets) updateItem(item.id, { verify_state: 'queued', verify_error: null });
  updateSearch(searchId, {
    status: 'queued',
    progress: 'En attente',
    error: null,
    stop_requested: 0,
  });
  discoveryQueue.push(`search:${searchId}`, async () => {
    await runReverify(searchId);
    emit('find.finished', { data: { searchId } });
  });
  return targets.length;
}

async function runReverify(searchId: number): Promise<void> {
  updateSearch(searchId, { status: 'running', error: null });
  try {
    const toVerify = itemsToVerify(searchId);
    if (toVerify.length > 0) await verifyAll(searchId, toVerify, 'Revérification');
    const failed = listItems(searchId).filter(
      (item) => item.status === 'pending' && item.verifyState === 'error',
    ).length;
    updateSearch(searchId, {
      status: 'done',
      progress: failed
        ? `Revérification terminée : ${failed} candidat${failed > 1 ? 's' : ''} encore en erreur.`
        : 'Revérification terminée.',
    });
  } catch (error) {
    if (error instanceof StopSearch) {
      updateSearch(searchId, {
        status: error.status,
        progress: null,
        error: error.message,
        stop_requested: 0,
      });
      return;
    }
    throw error;
  }
}

// --- 4. Manual validation -------------------------------------------------------------------------------------------

function leadNotes(item: DiscoveryItem, prompt: string): string {
  const lines = [
    `Trouvé par la recherche « ${prompt} »${item.fitScore !== null ? ` (score ${item.fitScore}/100)` : ''}.`,
  ];
  if (item.fitReason) lines.push(item.fitReason);
  for (const [key, value] of Object.entries(item.enrichments)) {
    if (value.value) lines.push(`${key.replace(/_/g, ' ')} : ${value.value}`);
  }
  if (item.instagram) lines.push(`Instagram : ${item.instagram}`);
  if (item.googleMapsUrl) lines.push(`Google Maps : ${item.googleMapsUrl}`);
  if (item.country) lines.push(`Pays : ${item.country}`);
  if (item.qualification)
    lines.push(
      `Qualification : ${item.qualification.status.replace('_', ' ')} (${
        item.qualification.reasons
          .filter((reason) => reason.tone !== 'ok')
          .map((reason) => reason.text)
          .join(' ; ') || 'aucun signal'
      })`,
    );
  const company = item.checks?.company;
  if (company?.officialName)
    lines.push(
      `Registre : ${company.officialName}${company.siret ? `, SIRET ${company.siret}` : ''}${company.naf ? `, NAF ${company.naf}` : ''} (${company.status})`,
    );
  if (item.checks && item.email && !['valid', 'unknown'].includes(item.checks.email.status))
    lines.push(`E-mail trouvé mais invalide (non repris) : ${item.email}`);
  if (item.checks && item.phone && item.checks.phone.status !== 'valid')
    lines.push(`Téléphone trouvé mais invalide (non repris) : ${item.phone}`);
  if (item.foundVia?.query) lines.push(`Trouvé via la recherche web « ${item.foundVia.query} »`);
  if (item.address) lines.push(`Adresse : ${item.address}`);
  if (item.origins.length)
    lines.push(
      `Sources : ${[...new Set(item.origins.map((origin) => sourceName(origin.source)))].join(', ')}`,
    );
  return lines.join('\n').slice(0, 5000);
}

/** “Keep”: creates the leads (status “to call”) and starts collecting from their sites */
export function acceptItems(ids: readonly number[]): DiscoveryAcceptReport {
  const report: DiscoveryAcceptReport = { accepted: [], skipped: [] };
  for (const item of getItems(ids)) {
    if (item.status === 'accepted') {
      report.skipped.push({ itemId: item.id, reason: 'déjà gardé' });
      continue;
    }
    if (item.status === 'duplicate' || item.status === 'blocked') {
      report.skipped.push({ itemId: item.id, reason: item.statusReason ?? item.status });
      continue;
    }
    const prompt = getSearchRow(item.searchId).prompt;
    // A contact judged invalid is never reused as good: it stays in the notes, flagged
    const emailOk = !item.checks || ['valid', 'unknown'].includes(item.checks.email.status);
    const phoneOk = !item.checks || item.checks.phone.status === 'valid';
    const result = importRows(
      [
        {
          name: item.name,
          website: item.website,
          email: emailOk ? item.email : null,
          phone: phoneOk ? (item.checks?.phone.e164 ?? item.phone) : null,
          city: item.city,
          notes: runHook('find.notes', [leadNotes(item, prompt)], { itemId: item.id })
            .join('\n')
            .slice(0, 5000),
        },
      ],
      `recherche: ${prompt}`.slice(0, 200),
      true,
      getSearchRow(item.searchId).journey ?? 'call_first',
    );
    const created = result.created[0];
    if (created) {
      // What modules noted about it during triage follows it
      emit('find.accepted', { leadId: created.id, data: { itemId: item.id } });
      // So does what we wanted to sell them
      if (item.salesPlan) updateLead(created.id, { sales_plan: JSON.stringify(item.salesPlan) });
      if (item.otherWebsites.length)
        updateLead(created.id, { other_websites: JSON.stringify(item.otherWebsites) });
      updateItem(item.id, {
        status: 'accepted',
        status_reason: null,
        lead_id: created.id,
        reject_code: null,
        reject_note: null,
      });
      // Kept after being discarded: the discard no longer counts for the instructions
      if (item.status === 'rejected') withdrawFeedback(item.id);
      report.accepted.push({ itemId: item.id, leadId: created.id });
      continue;
    }
    const problem = result.blocked[0] ?? result.duplicates[0] ?? result.invalid[0];
    const status = result.blocked[0] ? 'blocked' : result.duplicates[0] ? 'duplicate' : item.status;
    updateItem(item.id, { status, status_reason: problem?.reason ?? null });
    report.skipped.push({ itemId: item.id, reason: problem?.reason ?? 'non importé' });
  }
  return report;
}

/**
 * “Discard” (rejected) or put back to pending (pending); a kept, duplicate or blocked candidate does not change. The
 * discard keeps its reason (code and note, or none with “Skip”) on the candidate and in the discard history; putting it
 * back up for validation removes the discard from the history (it no longer counts for the instructions).
 */
export function setItemsStatus(
  ids: readonly number[],
  status: 'rejected' | 'pending',
  reason: RejectReasonInput = { code: null, note: null },
): number {
  let changed = 0;
  const prompts = new Map<number, string>();
  const promptOf = (searchId: number) => {
    if (!prompts.has(searchId)) prompts.set(searchId, getSearchRow(searchId).prompt);
    return prompts.get(searchId)!;
  };
  transaction(() => {
    for (const item of getItems(ids)) {
      if (item.status !== 'pending' && item.status !== 'rejected') continue;
      if (status === 'rejected') {
        // Already discarded: its reason is updated, the old discard is removed
        if (item.status === 'rejected') withdrawFeedback(item.id);
        updateItem(item.id, { status, reject_code: reason.code, reject_note: reason.note });
        recordRejection(item, promptOf(item.searchId), reason);
      } else {
        if (item.status === 'pending') continue;
        updateItem(item.id, { status, reject_code: null, reject_note: null });
        withdrawFeedback(item.id);
      }
      changed += 1;
    }
  });
  return changed;
}

export function removeSearch(id: number): void {
  const row = getSearchRow(id);
  if (isActive(row.status)) throw new StateError('Arrête la recherche avant de la supprimer.');
  deleteSearch(id);
}
