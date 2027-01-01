/** Search for new clients: requests, places found, open sources, rejections and learned instructions. */
import {
  type AiProvider,
  type Journey,
  type ModelChoice,
  type PlaceKindId,
  type PlaceKindInfo,
  type ProviderCost,
  type SalesPlan,
  tr,
} from '../../../sdk/shared.js';
import type { BusinessType } from './business-types.js';

// ---------------------------------------------------------------------------------------------------------------------
// Lead search from a prompt. Contract of the /api/modules/find API, described in the README.

/** A business type, or `both`: all of them (shared/trade.ts) */
export type DiscoveryEntityType = string;

/** Enrichment column filled in for each candidate (on top of the contact details) */
export interface DiscoveryEnrichment {
  /** Short identifier (snake_case), key in DiscoveryItem.enrichments */
  key: string;
  /** Column label, in French */
  label: string;
  /** What Claude has to find */
  description: string;
}

export type DiscoverySearchStatus =
  'draft' | 'queued' | 'running' | 'done' | 'stopped' | 'stopped_budget' | 'interrupted' | 'error';

export const DISCOVERY_STATUS_LABELS: Record<DiscoverySearchStatus, string> = {
  draft: tr('To start'),
  queued: tr('Waiting'),
  running: tr('In progress'),
  done: tr('Finished'),
  stopped: tr('Search stopped'),
  stopped_budget: tr('Stopped (budget reached)'),
  interrupted: tr('Interrupted'),
  error: tr('Error'),
};

export interface DiscoveryPlan {
  entityType: DiscoveryEntityType;
  /** Target area, in plain words (“Lyon and its metro area”) */
  geography: string;
  /** ISO 3166-1 alpha-2 codes of the target countries */
  countries: string[];
  /** 3 to 6 short, verifiable statements */
  criteria: string[];
  enrichments: DiscoveryEnrichment[];
  /** Varied search queries (directories included) */
  searchQueries: string[];
  /** What we ask the free databases when no client type already says it; absent from an old plan */
  terms?: PlanTerms;
}

/** The trade being searched for, in each database's own words */
export interface PlanTerms {
  /** “garage”, “carrosserie” */
  words: string[];
  /** OpenStreetMap tags: “shop=car_repair” */
  osm: string[];
  /** French activity codes: “45.20A” */
  naf: string[];
  /** Overture categories: “automotive_repair” */
  overture: string[];
}

export interface DiscoveryCostEstimate {
  /** Range in dollars to reach the goal */
  lowUsd: number;
  highUsd: number;
  /** Estimated number of web searches ($10 per 1,000) */
  webSearches: number;
  /** Candidates to verify to reach the goal */
  candidates: number;
  /** Cap applied to this search, in dollars: its own if set, otherwise the default cap (setting) */
  capUsd: number;
  /** True if the search has its own cap */
  capIsCustom: boolean;
}

export interface DiscoverySearchSummary {
  id: number;
  prompt: string;
  title?: string | null;
  status: DiscoverySearchStatus;
  progress: string | null;
  error: string | null;
  targetCount: number;
  /** Spend of the search, in dollars */
  costUsd: number;
  /** The search's own cap, in dollars; null = default cap (discoveryMaxUsdPerSearch setting) */
  maxUsd: number | null;
  webSearches: number;
  /** Discovery and verification models, frozen at creation */
  model: string;
  verifyModel: string;
  provider: AiProvider;
  verifyProvider: AiProvider;
  /** Search replayed by this one with the other provider; null otherwise */
  replayOf: number | null;
  /** Journey given to the leads that are kept */
  journey: Journey;
  counts: {
    total: number;
    pending: number;
    accepted: number;
    rejected: number;
    duplicate: number;
    blocked: number;
    /** Candidates awaiting a decision and qualified (mandatory criteria met, no blocking signal, score ≥ threshold) */
    qualified: number;
    /** Candidates awaiting a decision, to check by hand (uncertainty or signal to review) */
    toReview: number;
    /**
     * Candidates awaiting a decision, not qualified (criterion contradicted, business closed, site unreachable with no
     * other evidence…)
     */
    notQualified: number;
    verifying: number;
  };
  createdAt: string;
  updatedAt: string;
}

export type DiscoveryVerdict = 'yes' | 'no' | 'unclear';

export interface DiscoveryCriterionResult {
  criterion: string;
  verdict: DiscoveryVerdict;
  /** Short evidence, in French */
  evidence: string;
  /** URLs actually visited by Claude (the others are removed) */
  sources: string[];
}

export interface DiscoveryEnrichmentValue {
  value: string | null;
  sources: string[];
}

/**
 * Criteria added to every search, on top of the user's. They cannot be removed and are verified with evidence like the
 * others. Between the two, the trade one (`searchFit`); the plan's area completes the last one.
 */
export const DISCOVERY_MANDATORY_CRITERIA = {
  active: {
    label: 'Business is operating',
    description:
      'Not marked “permanently closed”; recent activity (reviews, posts, calendar or prices up to date).',
  },
  area: {
    label: 'Matches the requested area',
    description: 'Address in the plan’s area (or any area).',
  },
} as const;

/** Automatic qualification of a verified candidate (computed on read with the threshold from the settings) */
export type DiscoveryQualification = 'qualified' | 'to_check' | 'not_qualified';

export interface QualificationReason {
  /** ok: check passed; warn: to be checked; danger: blocking */
  tone: 'ok' | 'warn' | 'danger';
  text: string;
}

export interface DiscoveryQualificationResult {
  status: DiscoveryQualification;
  reasons: QualificationReason[];
}

/** Is the site reachable? (GET request through the protected fetcher, redirects followed) */
export interface WebsiteCheck {
  /** skipped: social network page, not tested; none: no site */
  status: 'ok' | 'unreachable' | 'skipped' | 'none';
  url: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  detail: string | null;
}

/** Business in the French register (Recherche d'entreprises API), by SIRET or by name + city */
export interface CompanyCheck {
  /** skipped: outside France; not_found: no reliable match; error: API unreachable */
  status: 'active' | 'closed' | 'unknown' | 'not_found' | 'skipped' | 'error';
  method: 'siret' | 'name_city' | null;
  siret: string | null;
  siren: string | null;
  officialName: string | null;
  naf: string | null;
  nafLabel: string | null;
  address: string | null;
  detail: string | null;
}

export interface PhoneCheck {
  status: 'valid' | 'invalid' | 'none';
  raw: string | null;
  /** International format, when the number is readable */
  e164: string | null;
  detail: string | null;
}

export interface EmailCheck {
  /** no_mx: domain with no mail server; unknown: no DNS answer in time (never presented as valid) */
  status: 'valid' | 'invalid' | 'no_mx' | 'unknown' | 'none';
  value: string | null;
  domain: string | null;
  /** Main mail server found */
  mx: string | null;
  detail: string | null;
}

/** Automatic checks run after verification (without calling Claude) */
export interface DiscoveryChecks {
  website: WebsiteCheck;
  company: CompanyCheck;
  phone: PhoneCheck;
  email: EmailCheck;
  checkedAt: string;
}

/** Where a candidate comes from: the search query and the pages where it first appeared */
export interface DiscoveryProvenance {
  /** Web search query that surfaced the first source (null: page read directly) */
  query: string | null;
  /** Pages where the candidate was seen during discovery */
  sources: string[];
  /** Discovery round */
  round: number;
}

export type DiscoveryItemStatus = 'pending' | 'accepted' | 'rejected' | 'duplicate' | 'blocked';
export type DiscoveryVerifyState = 'queued' | 'running' | 'done' | 'error';

/** Contact details that can be added by hand to a candidate */
export type ManualContactField = 'phone' | 'email';

export interface DiscoveryItem {
  id: number;
  searchId: number;
  name: string;
  website: string | null;
  domain: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  googleMapsUrl: string | null;
  /** A business type, or `other`: none of those we're looking for */
  entityType: string | null;
  /** Why discovery picked it */
  discoveryNote: string | null;
  /** One entry per search criterion, in the same order (empty until verification is done) */
  criteria: DiscoveryCriterionResult[];
  /** Mandatory criteria, aligned with DISCOVERY_MANDATORY_CRITERIA (empty for a candidate verified before) */
  mandatory: DiscoveryCriterionResult[];
  /** Automatic checks (null until they are done) */
  checks: DiscoveryChecks | null;
  /** Qualification (null until verification is done) */
  qualification: DiscoveryQualificationResult | null;
  /** Found via: discovery query and pages */
  foundVia: DiscoveryProvenance | null;
  /** Pages actually read during verification (read in full, not just seen in a search result) */
  pagesRead: string[];
  /** SIRET read on the site (legal notice), if there is one */
  siret: string | null;
  /** Key: DiscoveryEnrichment.key */
  enrichments: Record<string, DiscoveryEnrichmentValue>;
  /** Source of each contact detail (phone, email, instagram, website, googleMapsUrl) */
  contactSources: Record<string, string | null>;
  /** Contact details added by hand during review */
  manualFields: ManualContactField[];
  fitScore: number | null;
  fitReason: string | null;
  sources: string[];
  verifyState: DiscoveryVerifyState;
  verifyError: string | null;
  status: DiscoveryItemStatus;
  /** Reason for a duplicate or a block */
  statusReason: string | null;
  /** Why you rejected it; null if it isn't rejected or was rejected without a reason */
  rejectReason: { code: RejectReasonCode | null; note: string | null } | null;
  leadId: number | null;
  /** Sites other than `website`, copied to the lead when it is kept */
  otherWebsites: string[];
  /** What we plan to sell them, copied to the lead when it is kept */
  salesPlan: SalesPlan | null;
  /** Data sources that found this candidate; empty: found by Claude's web search */
  origins: DiscoveryOrigin[];
  /** Source of each piece of data from the open sources (website, phone, email, address, siret, location…) */
  fieldSources: Record<string, DiscoverySourceId>;
  /** Postal address given by an open source */
  address: string | null;
}

export interface DiscoverySearchDetail extends DiscoverySearchSummary {
  plan: DiscoveryPlan;
  /** Labels of the mandatory criteria, plan area included, aligned with DiscoveryItem.mandatory */
  mandatoryCriteria: string[];
  /** Score threshold for “qualified” (setting) */
  qualificationThreshold: number;
  /** Web search queries actually run by Claude, in order */
  queriesRun: string[];
  rounds: number;
  /** Original search when this one replays it with the other provider */
  replayOfSearch: DiscoverySearchLink | null;
  /** Searches that replay this one with the other provider */
  replays: DiscoverySearchLink[];
  /** Cost of the search per provider */
  costByProvider: ProviderCost[];
  estimate: DiscoveryCostEstimate;
  /** Learned instructions frozen on the search and injected into its prompts */
  learnedRules: LearnedRuleSnapshot[];
  /** True if the active instructions have changed since: the search keeps its own until you replace them */
  learnedRulesOutdated: boolean;
  /** Banner “N new rejections: update the instructions?”; null when there is nothing to suggest */
  learningSuggestion: number | null;
  items: DiscoveryItem[];
}

/** Link to a replayed or original search */
export interface DiscoverySearchLink {
  id: number;
  provider: AiProvider;
  model: string;
  status: DiscoverySearchStatus;
  /** Spend, in dollars: used as an estimate before replaying */
  costUsd: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Claude / OpenAI comparison on lead search: GET /api/modules/find/benchmark

/** Finished or stopped searches of one provider and one discovery model */
export interface DiscoveryBenchmarkGroup {
  provider: AiProvider;
  /** Discovery model */
  model: string;
  /** Verification models used by these searches */
  verifyModels: ModelChoice[];
  searches: number;
  /** New candidates (excluding duplicates of existing leads and blocked contacts) */
  candidates: number;
  /** Computed qualification, whatever your decision (kept, rejected, pending) */
  qualified: number;
  toConfirm: number;
  notQualified: number;
  /** Candidates without a qualification (verification failed or not done yet) */
  unverified: number;
  /** Total spend, plans included, in dollars */
  costUsd: number;
  costPerQualifiedUsd: number | null;
  /** Average duration, from the first to the last model call after the plan; null without a call */
  avgDurationMs: number | null;
}

/** One search of a replayed pair */
export interface DiscoveryBenchmarkSide {
  searchId: number;
  provider: AiProvider;
  model: string;
  verifyProvider: AiProvider;
  verifyModel: string;
  status: DiscoverySearchStatus;
  /** Finished or stopped: counted in the comparison */
  finished: boolean;
  candidates: number;
  qualified: number;
  /** Spend excluding the plan (the replayed search reuses the plan without paying for it), in dollars */
  costUsd: number;
  costPerQualifiedUsd: number | null;
}

export interface DiscoveryBenchmarkPair {
  prompt: string;
  original: DiscoveryBenchmarkSide;
  replay: DiscoveryBenchmarkSide;
}

export interface DiscoveryBenchmarkResponse {
  groups: DiscoveryBenchmarkGroup[];
  /** Searches replayed with the other provider, most recent first */
  pairs: DiscoveryBenchmarkPair[];
  /** Searches counted (finished or stopped) */
  counted: number;
  /** Searches running or queued, not counted yet */
  running: number;
  /** Searches not yet launched, interrupted or failed, not counted */
  other: number;
}

export interface DiscoveryAcceptReport {
  accepted: { itemId: number; leadId: number }[];
  skipped: { itemId: number; reason: string }[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Free data sources: Sirene, OpenStreetMap, Overture Maps, Foursquare OS Places, Google Places (free quota), alongside
// Claude's web search. Routes /api/modules/find/sources, described in the README.

/** Those that come with the app. Yours are added to them from Settings → Sources (server/sources/registry). */
export const DISCOVERY_SOURCES = [
  'claude',
  'sirene',
  'osm',
  'overture',
  'foursquare',
  'google',
] as const;
export type BuiltinSourceId = (typeof DISCOVERY_SOURCES)[number];
/** A source, built in or added: stored with each candidate found, it never changes and is never reused */
export type DiscoverySourceId = string;
/** Sources other than the AI's web search */
export type FreeSourceId = string;

/** web: the AI's search; builtin: a built-in database; api: an address you provided; service: a remote module */
export type SourceType = 'web' | 'builtin' | 'api' | 'service';
export interface SourceInfo {
  id: DiscoverySourceId;
  /** In French for the built-in ones: the UI has its own names */
  name: string;
  type: SourceType;
  /** Finds new clients. Google only fills in those from the others. */
  finds: boolean;
}

/** A record from an open source attached to a candidate */
export interface DiscoveryOrigin {
  source: FreeSourceId;
  /** Identifier in the source (SIRET, node/123, GERS id, fsq_place_id, Google place id) */
  externalId: string;
  /** Public page of the record, if there is one */
  url: string | null;
  /** License of this record's data */
  license: string | null;
  /** Category in the source (NAF, OSM tag, Overture category…) */
  category: string | null;
}

export interface SireneNafRule {
  /** NAF rev. 2 code (“59.20Z”); NAF 2025 as soon as the API accepts it as a filter */
  code: string;
  label: string;
  entityType: string;
  /** Words searched in the name or address (one query per word); empty: every establishment with the code */
  keywords: string[];
  enabled: boolean;
}

/** A source's words for each business type */
export type TermsByKind = Record<string, string[]>;

export interface SourcesConfig {
  /** Sources ticked by default for a new search */
  enabled: Record<DiscoverySourceId, boolean>;
  /** Place types searched in Sirene, OpenStreetMap, Overture and Foursquare */
  placeKinds: Record<PlaceKindId, boolean>;
  /** NAF codes added by hand, on top of the ticked place types (advanced settings) */
  sirene: { naf: SireneNafRule[]; maxPagesPerQuery: number };
  /**
   * Tags added by hand, on top of the place types: Overpass “key=value” or “key~expression” selectors; studio=* assumes
   * amenity=studio. Grouped by business type, like the categories below.
   */
  osm: { tags: TermsByKind };
  /** Overture categories (taxonomy.primary) added by hand; minimum confidence of Overture records (0 to 1) */
  overture: { categories: TermsByKind; minConfidence: number };
  /** Pieces of Foursquare category labels (“Recording Studio”) added by hand */
  foursquare: { categories: TermsByKind };
  /** Monthly cap on Google requests (below the Enterprise SKU's free quota of 1,000) */
  google: { monthlyCap: number };
  /** How long source responses are reused, in days */
  cacheDays: number;
  /** Longest side of the area (degrees) beyond which OSM, Overture and Foursquare are not queried */
  maxAreaDegrees: number;
}

export interface SourceAvailability {
  available: boolean;
  /** The API key to add, if that is what's missing */
  missingKey?: string;
  /** Why the source can't be used (missing key, DuckDB unavailable…) */
  reason: string | null;
}

export interface SourcesStatus {
  availability: Record<DiscoverySourceId, SourceAvailability>;
  googleUsage: { month: string; used: number; cap: number; freeTier: number };
}

export interface SourcesSettingsResponse {
  config: SourcesConfig;
  defaults: SourcesConfig;
  /** True if a configuration is saved (otherwise default values) */
  stored: boolean;
  status: SourcesStatus;
  /** Suggested place types, with their mapping in each source */
  placeKinds: PlaceKindInfo[];
  /** Among them, those you wrote */
  ownTypes: BusinessType[];
  sources: SourceInfo[];
}

/** Area of a search, geocoded with Nominatim (OpenStreetMap) */
export interface ResolvedArea {
  query: string;
  label: string;
  /** [west, south, east, north] in degrees */
  bbox: [number, number, number, number];
  countryCode: string | null;
  /** French departments covered (Sirene) */
  departements: string[];
  kind: string;
}

export interface SearchSourcesSelection {
  sources: Record<DiscoverySourceId, boolean>;
  /** Area to geocode instead of the plan's area (null: plan area) */
  areaQuery: string | null;
}

export interface SourceRunStat {
  source: FreeSourceId;
  /** ok: queried; cached: response reused; skipped: not queried (reason); error */
  state: 'ok' | 'cached' | 'skipped' | 'error';
  /** Records received from the source */
  fetched: number;
  detail: string | null;
  at: string;
}

export interface SearchSourceStats {
  area: ResolvedArea | null;
  areaError: string | null;
  sources: SourceRunStat[];
  /** The search's pool of free candidates, after merging */
  pool: { total: number; waiting: number; inserted: number; filtered: number; duplicates: number };
  /** Candidates enriched by Google during this search */
  googleEnriched: number;
  updatedAt: string | null;
}

/**
 * Result of “Also search open sources”, POST /api/modules/find/sources/searches/:id/open-data: places found after
 * merging, and what became of them. Nothing is verified or paid for.
 */
export interface OpenDataSummary {
  /** Distinct places found (records from the different sources merged) */
  found: number;
  /** Already candidates of this search: the source is added to their record */
  matched: number;
  /** New, awaiting verification in the pool */
  waiting: number;
  /** Already in the leads, in another search or in “Do not contact” */
  elsewhere: number;
  /** Rejected automatically: closed, outside the area, not the type searched for, unreliable */
  filtered: number;
  /** Area not found: no source queried */
  areaError: string | null;
  sources: SourceRunStat[];
}

export interface SearchSourcesResponse {
  selection: SearchSourcesSelection;
  stats: SearchSourceStats;
  availability: Record<DiscoverySourceId, SourceAvailability>;
  sources: SourceInfo[];
}

// ---------------------------------------------------------------------------------------------------------------------
// “Sources” page: GET /api/modules/find/sources/overview, read only. What each connector has brought in, its state and
// its limits; the descriptive texts (what it brings, cost, license) are in the UI.

/**
 * connected: usable and ticked by default; disabled: usable but not ticked by default; missing_key: environment
 * variable absent; unavailable: unavailable for another reason (DuckDB absent…)
 */
export type SourceConnectorState = 'connected' | 'disabled' | 'missing_key' | 'unavailable';

export interface SourceOverviewEntry {
  source: DiscoverySourceId;
  name: string;
  type: SourceType;
  finds: boolean;
  state: SourceConnectorState;
  /** Readable reason when the source can't be used */
  stateDetail: string | null;
  /** .env variable that needs to be added (missing key) */
  missingEnv: string | null;
  enabledByDefault: boolean;
  /** Candidates from all searches that this connector found (or filled in, for Google) */
  candidates: number;
  /** Among them, those kept as leads */
  accepted: number;
  /** Records from this connector kept in our database (source_records); null for the AI web search */
  records: number | null;
  /** Last response received from the connector (query cache or last AI call) */
  lastUsedAt: string | null;
}

export interface SourceOverviewSearch {
  id: number;
  prompt: string;
  createdAt: string;
  total: number;
  /** Candidates of the search per connector (a candidate found by two connectors counts for both) */
  bySource: Record<DiscoverySourceId, number>;
}

export interface SourcesOverviewResponse {
  sources: SourceOverviewEntry[];
  /** Last five searches */
  recentSearches: SourceOverviewSearch[];
  ai: {
    /** Provider and model of the web search and verification */
    search: ModelChoice;
    verification: ModelChoice;
    anthropicConfigured: boolean;
    openaiConfigured: boolean;
    /** Spend on lead searches this month, all providers */
    month: string;
    costUsd: number;
    calls: number;
    webSearches: number;
    budgetUsd: number;
    /** Price of one web search, in dollars, per provider */
    webSearchUsd: Record<AiProvider, number>;
  };
  google: { month: string; used: number; cap: number; freeTier: number; enriched: number };
  cacheDays: number;
  maxAreaDegrees: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Explained rejections and learned instructions: GET /api/modules/find/learning

/** Quick reasons offered when you reject a candidate, in the order of keys 1 to 7 */
export const REJECT_REASONS = [
  { code: 'not_target', label: tr('Not the kind of client I’m looking for') },
  { code: 'closed', label: tr('Closed / no longer exists') },
  { code: 'too_big', label: tr('Too big or a chain') },
  { code: 'has_booking_tool', label: tr('Already has booking software') },
  { code: 'out_of_area', label: tr('Outside the area') },
  { code: 'duplicate', label: tr('A duplicate') },
  { code: 'other', label: tr('Other') },
] as const;
export type RejectReasonCode = (typeof REJECT_REASONS)[number]['code'];
export const REJECT_REASON_CODES = REJECT_REASONS.map((reason) => reason.code) as [
  RejectReasonCode,
  ...RejectReasonCode[],
];

/** Reason given when rejecting; code null = “Skip” (rejected without a reason) */
export interface RejectReasonInput {
  code: RejectReasonCode | null;
  note: string | null;
}

/** Candidate as it was at the time of rejection */
export interface RejectCandidateSnapshot {
  name: string;
  city: string | null;
  country: string | null;
  entityType: DiscoveryItem['entityType'];
  website: string | null;
  fitScore: number | null;
  /** Main reason given by the AI (fitReason, otherwise the discovery note) */
  aiReason: string | null;
}

export interface RejectFeedback {
  id: number;
  itemId: number | null;
  searchId: number | null;
  searchPrompt: string;
  code: RejectReasonCode | null;
  note: string | null;
  candidate: RejectCandidateSnapshot;
  createdAt: string;
  /** Candidate put back for review or kept since: the rejection no longer counts */
  withdrawnAt: string | null;
  /** Already sent to the AI in an accepted instructions update */
  processedAt: string | null;
}

export interface LearnedRule {
  id: number;
  text: string;
  enabled: boolean;
  origin: 'ai' | 'manual';
  /** Rejections the instruction is drawn from */
  feedbackIds: number[];
  createdAt: string;
  updatedAt: string;
}

/** Instruction frozen on a search (text at launch time) */
export interface LearnedRuleSnapshot {
  id: number;
  text: string;
}

export type RuleChangeAction = 'keep' | 'update' | 'new' | 'remove';

/** One line of the AI's proposal, to accept or adjust before saving */
export interface RuleChange {
  action: RuleChangeAction;
  /** Existing instruction (keep, update, remove); null for a new one */
  ruleId: number | null;
  /** Proposed text (for remove: current text) */
  text: string;
  /** Current text, for comparison (update, keep, remove) */
  previousText: string | null;
  feedbackIds: number[];
  /** Why, in one sentence */
  why: string;
}

export interface RuleProposal {
  changes: RuleChange[];
  summary: string;
  /** Rejections sent to the AI: marked as processed when you accept the proposal */
  feedbackIds: number[];
  costUsd: number;
  provider: AiProvider;
  model: string;
  createdAt: string;
}

export interface LearningResponse {
  feedback: RejectFeedback[];
  rules: LearnedRule[];
  /** Rejections with a reason, not yet sent to the AI or removed */
  unprocessed: number;
  /** Suggestion banner (multiple of 10 reached and not hidden); null otherwise */
  suggestion: number | null;
  /** Estimated cost of “Update instructions”, in dollars */
  estimateUsd: number;
  model: ModelChoice;
  /** Latest AI proposal, neither accepted nor dropped yet */
  proposal: RuleProposal | null;
}

/** Candidate of a search kept as this lead: `lead.modules.find` */
export interface LeadOrigin {
  searchId: number;
  itemId: number;
  googleMapsUrl: string | null;
}
