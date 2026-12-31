/**
 * Recherche de nouveaux clients : demandes, lieux trouvés, sources ouvertes, écarts et consignes
 * apprises.
 */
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
// Recherche de prospects à partir d'un prompt. Contrat de l'API /api/modules/find, décrit dans le README.

/** Un type d'établissement, ou `both` : tous (shared/trade.ts) */
export type DiscoveryEntityType = string;

/** Colonne d'enrichissement remplie pour chaque candidat (en plus des coordonnées) */
export interface DiscoveryEnrichment {
  /** Identifiant court (snake_case), clé dans DiscoveryItem.enrichments */
  key: string;
  /** Libellé de la colonne, en français */
  label: string;
  /** Ce que Claude doit trouver */
  description: string;
}

export type DiscoverySearchStatus =
  'draft' | 'queued' | 'running' | 'done' | 'stopped' | 'stopped_budget' | 'interrupted' | 'error';

export const DISCOVERY_STATUS_LABELS: Record<DiscoverySearchStatus, string> = {
  draft: tr('À lancer'),
  queued: tr('En attente'),
  running: tr('En cours'),
  done: tr('Terminée'),
  stopped: tr('Arrêtée'),
  stopped_budget: tr('Arrêtée (budget atteint)'),
  interrupted: tr('Interrompue'),
  error: tr('Erreur'),
};

export interface DiscoveryPlan {
  entityType: DiscoveryEntityType;
  /** Zone visée, en clair (« Lyon et sa métropole ») */
  geography: string;
  /** Codes pays ISO 3166-1 alpha-2 visés */
  countries: string[];
  /** 3 à 6 affirmations courtes et vérifiables */
  criteria: string[];
  enrichments: DiscoveryEnrichment[];
  /** Requêtes de recherche variées (annuaires compris) */
  searchQueries: string[];
  /** Ce qu'on demande aux bases gratuites quand aucun type de clients ne le dit déjà ; absent d'un plan ancien */
  terms?: PlanTerms;
}

/** Le métier cherché, dans les mots de chaque base */
export interface PlanTerms {
  /** « garage », « carrosserie » */
  words: string[];
  /** Tags d'OpenStreetMap : « shop=car_repair » */
  osm: string[];
  /** Codes d'activité français : « 45.20A » */
  naf: string[];
  /** Catégories d'Overture : « automotive_repair » */
  overture: string[];
}

export interface DiscoveryCostEstimate {
  /** Fourchette en dollars pour atteindre l'objectif */
  lowUsd: number;
  highUsd: number;
  /** Nombre de recherches web estimé (10 $ les 1 000) */
  webSearches: number;
  /** Candidats à vérifier pour obtenir l'objectif */
  candidates: number;
  /** Plafond appliqué à cette recherche, en dollars : le sien s'il est fixé, sinon le plafond par défaut (réglage) */
  capUsd: number;
  /** Vrai si la recherche a son propre plafond */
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
  /** Dépense de la recherche, en dollars */
  costUsd: number;
  /** Plafond propre à la recherche, en dollars ; null = plafond par défaut (réglage discoveryMaxUsdPerSearch) */
  maxUsd: number | null;
  webSearches: number;
  /** Modèles de la découverte et de la vérification, figés à la création */
  model: string;
  verifyModel: string;
  provider: AiProvider;
  verifyProvider: AiProvider;
  /** Recherche rejouée par celle-ci avec l'autre fournisseur ; null sinon */
  replayOf: number | null;
  /** Parcours donné aux prospects gardés */
  journey: Journey;
  counts: {
    total: number;
    pending: number;
    accepted: number;
    rejected: number;
    duplicate: number;
    blocked: number;
    /** Candidats en attente de décision et qualifiés (critères obligatoires remplis, aucun signal bloquant, score ≥ seuil) */
    qualified: number;
    /** Candidats en attente de décision, à vérifier à la main (incertitude ou signal à contrôler) */
    toReview: number;
    /** Candidats en attente de décision, non qualifiés (critère contredit, entreprise fermée, site injoignable sans autre preuve…) */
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
  /** Preuve courte, en français */
  evidence: string;
  /** URL réellement consultées par Claude (les autres sont retirées) */
  sources: string[];
}

export interface DiscoveryEnrichmentValue {
  value: string | null;
  sources: string[];
}

/**
 * Critères ajoutés à chaque recherche, en plus de ceux de l'utilisateur. Ils ne se retirent pas et sont vérifiés avec
 * preuve comme les autres. Entre les deux, celui du métier (`searchFit`) ; la zone du plan complète le dernier.
 */
export const DISCOVERY_MANDATORY_CRITERIA = {
  active: {
    label: 'Établissement en activité',
    description:
      'Pas marqué « définitivement fermé » ; activité récente (avis, publications, agenda ou tarifs à jour).',
  },
  area: {
    label: 'Correspond à la zone demandée',
    description: 'Adresse dans la zone du plan (ou zone libre).',
  },
} as const;

/** Qualification automatique d'un candidat vérifié (calculée à la lecture avec le seuil des réglages) */
export type DiscoveryQualification = 'qualifie' | 'a_verifier' | 'non_qualifie';

export interface QualificationReason {
  /** ok : contrôle passé ; warn : à vérifier ; danger : bloquant */
  tone: 'ok' | 'warn' | 'danger';
  text: string;
}

export interface DiscoveryQualificationResult {
  status: DiscoveryQualification;
  reasons: QualificationReason[];
}

/** Site joignable ? (requête GET via le récupérateur protégé, redirections suivies) */
export interface WebsiteCheck {
  /** skipped : page de réseau social, non testée ; none : pas de site */
  status: 'ok' | 'unreachable' | 'skipped' | 'none';
  url: string | null;
  finalUrl: string | null;
  httpStatus: number | null;
  detail: string | null;
}

/** Entreprise au registre français (API Recherche d'entreprises), par SIRET ou par nom + ville */
export interface CompanyCheck {
  /** skipped : hors France ; not_found : aucune correspondance sûre ; error : API injoignable */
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
  /** Format international, quand le numéro est lisible */
  e164: string | null;
  detail: string | null;
}

export interface EmailCheck {
  /** no_mx : domaine sans serveur de messagerie ; unknown : DNS sans réponse à temps (jamais présenté comme valide) */
  status: 'valid' | 'invalid' | 'no_mx' | 'unknown' | 'none';
  value: string | null;
  domain: string | null;
  /** Serveur de messagerie principal trouvé */
  mx: string | null;
  detail: string | null;
}

/** Contrôles automatiques faits après la vérification (sans appel à Claude) */
export interface DiscoveryChecks {
  website: WebsiteCheck;
  company: CompanyCheck;
  phone: PhoneCheck;
  email: EmailCheck;
  checkedAt: string;
}

/** D'où vient un candidat : la requête de recherche et les pages où il est apparu la première fois */
export interface DiscoveryProvenance {
  /** Requête de recherche web qui a fait apparaître la première source (null : page lue directement) */
  query: string | null;
  /** Pages où le candidat a été vu à la découverte */
  sources: string[];
  /** Tour de découverte */
  round: number;
}

export type DiscoveryItemStatus = 'pending' | 'accepted' | 'rejected' | 'duplicate' | 'blocked';
export type DiscoveryVerifyState = 'queued' | 'running' | 'done' | 'error';

/** Coordonnées qu'on peut ajouter à la main sur un candidat */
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
  /** Un type d'établissement, ou `other` : aucun de ceux qu'on cherche */
  entityType: string | null;
  /** Pourquoi la découverte l'a retenu */
  discoveryNote: string | null;
  /** Une entrée par critère de la recherche, dans le même ordre (vide tant que la vérification n'est pas faite) */
  criteria: DiscoveryCriterionResult[];
  /** Critères obligatoires, alignés sur DISCOVERY_MANDATORY_CRITERIA (vide pour un candidat vérifié avant) */
  mandatory: DiscoveryCriterionResult[];
  /** Contrôles automatiques (null tant qu'ils ne sont pas faits) */
  checks: DiscoveryChecks | null;
  /** Qualification (null tant que la vérification n'est pas faite) */
  qualification: DiscoveryQualificationResult | null;
  /** Trouvé via : requête et pages de la découverte */
  foundVia: DiscoveryProvenance | null;
  /** Pages réellement lues pendant la vérification (lecture complète, pas seulement vues dans un résultat de recherche) */
  pagesRead: string[];
  /** SIRET lu sur le site (mentions légales), s'il y en a un */
  siret: string | null;
  /** Clé : DiscoveryEnrichment.key */
  enrichments: Record<string, DiscoveryEnrichmentValue>;
  /** Source de chaque coordonnée (phone, email, instagram, website, googleMapsUrl) */
  contactSources: Record<string, string | null>;
  /** Coordonnées ajoutées à la main pendant la revue */
  manualFields: ManualContactField[];
  fitScore: number | null;
  fitReason: string | null;
  sources: string[];
  verifyState: DiscoveryVerifyState;
  verifyError: string | null;
  status: DiscoveryItemStatus;
  /** Raison d'un doublon ou d'un blocage */
  statusReason: string | null;
  /** Pourquoi tu l'as écarté ; null s'il n'est pas écarté ou écarté sans raison */
  rejectReason: { code: RejectReasonCode | null; note: string | null } | null;
  leadId: number | null;
  /** Autres sites que `website`, repris sur le prospect quand il est gardé */
  otherWebsites: string[];
  /** Ce qu'on compte lui vendre, repris sur le prospect quand il est gardé */
  salesPlan: SalesPlan | null;
  /** Sources de données qui ont trouvé ce candidat ; vide : trouvé par la recherche web de Claude */
  origins: DiscoveryOrigin[];
  /** Source de chaque donnée venue des sources ouvertes (website, phone, email, address, siret, location…) */
  fieldSources: Record<string, DiscoverySourceId>;
  /** Adresse postale donnée par une source ouverte */
  address: string | null;
}

export interface DiscoverySearchDetail extends DiscoverySearchSummary {
  plan: DiscoveryPlan;
  /** Libellés des critères obligatoires, zone du plan comprise, alignés sur DiscoveryItem.mandatory */
  mandatoryCriteria: string[];
  /** Seuil de score pour « qualifié » (réglage) */
  qualificationThreshold: number;
  /** Requêtes de recherche web réellement lancées par Claude, dans l'ordre */
  queriesRun: string[];
  rounds: number;
  /** Recherche d'origine quand celle-ci la rejoue avec l'autre fournisseur */
  replayOfSearch: DiscoverySearchLink | null;
  /** Recherches qui rejouent celle-ci avec l'autre fournisseur */
  replays: DiscoverySearchLink[];
  /** Coût de la recherche par fournisseur */
  costByProvider: ProviderCost[];
  estimate: DiscoveryCostEstimate;
  /** Consignes apprises figées sur la recherche et injectées dans ses prompts */
  learnedRules: LearnedRuleSnapshot[];
  /** Vrai si les consignes actives ont changé depuis : la recherche garde les siennes tant que tu ne les remplaces pas */
  learnedRulesOutdated: boolean;
  /** Bandeau « N nouveaux écarts : mettre à jour les consignes ? » ; null quand il n'y a rien à proposer */
  learningSuggestion: number | null;
  items: DiscoveryItem[];
}

/** Lien vers une recherche rejouée ou d'origine */
export interface DiscoverySearchLink {
  id: number;
  provider: AiProvider;
  model: string;
  status: DiscoverySearchStatus;
  /** Dépense, en dollars : sert d'estimation avant de rejouer */
  costUsd: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Comparaison Claude / OpenAI sur la recherche de prospects : GET /api/modules/find/benchmark

/** Recherches terminées ou arrêtées d'un fournisseur et d'un modèle de découverte */
export interface DiscoveryBenchmarkGroup {
  provider: AiProvider;
  /** Modèle de la découverte */
  model: string;
  /** Modèles de vérification utilisés par ces recherches */
  verifyModels: ModelChoice[];
  searches: number;
  /** Candidats nouveaux (hors doublons de prospects existants et contacts bloqués) */
  candidates: number;
  /** Qualification calculée, quelle que soit ta décision (gardé, écarté, en attente) */
  qualified: number;
  toConfirm: number;
  notQualified: number;
  /** Candidats sans qualification (vérification en erreur ou pas encore faite) */
  unverified: number;
  /** Dépense totale, plans compris, en dollars */
  costUsd: number;
  costPerQualifiedUsd: number | null;
  /** Durée moyenne, du premier au dernier appel au modèle après le plan ; null sans appel */
  avgDurationMs: number | null;
}

/** Une recherche d'une paire rejouée */
export interface DiscoveryBenchmarkSide {
  searchId: number;
  provider: AiProvider;
  model: string;
  verifyProvider: AiProvider;
  verifyModel: string;
  status: DiscoverySearchStatus;
  /** Terminée ou arrêtée : comptée dans la comparaison */
  finished: boolean;
  candidates: number;
  qualified: number;
  /** Dépense hors plan (la recherche rejouée reprend le plan sans le payer), en dollars */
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
  /** Recherches rejouées avec l'autre fournisseur, la plus récente d'abord */
  pairs: DiscoveryBenchmarkPair[];
  /** Recherches comptées (terminées ou arrêtées) */
  counted: number;
  /** Recherches en cours ou en attente, pas encore comptées */
  running: number;
  /** Recherches à lancer, interrompues ou en erreur, non comptées */
  other: number;
}

export interface DiscoveryAcceptReport {
  accepted: { itemId: number; leadId: number }[];
  skipped: { itemId: number; reason: string }[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Sources de données gratuites : Sirene, OpenStreetMap, Overture Maps, Foursquare OS Places, Google Places
// (quota gratuit), à côté de la recherche web de Claude. Routes /api/modules/find/sources, décrites dans le README.

/** Celles qui viennent avec l'application. Les tiennes s'y ajoutent depuis Réglages → Sources (server/sources/registry). */
export const DISCOVERY_SOURCES = [
  'claude',
  'sirene',
  'osm',
  'overture',
  'foursquare',
  'google',
] as const;
export type BuiltinSourceId = (typeof DISCOVERY_SOURCES)[number];
/** Une source, d'ici ou ajoutée : gardé avec chaque candidat trouvé, il ne change plus et ne ressert jamais */
export type DiscoverySourceId = string;
/** Sources autres que la recherche web de l'IA */
export type FreeSourceId = string;

/** web : la recherche de l'IA ; builtin : une base d'ici ; api : une adresse que tu as donnée ; service : un module distant */
export type SourceType = 'web' | 'builtin' | 'api' | 'service';
export interface SourceInfo {
  id: DiscoverySourceId;
  /** En français pour celles d'ici : l'interface a ses propres noms */
  name: string;
  type: SourceType;
  /** Trouve de nouveaux clients. Google complète seulement ceux des autres. */
  finds: boolean;
}

/** Une fiche d'une source ouverte rattachée à un candidat */
export interface DiscoveryOrigin {
  source: FreeSourceId;
  /** Identifiant dans la source (SIRET, node/123, GERS id, fsq_place_id, place id Google) */
  externalId: string;
  /** Page publique de la fiche, si elle existe */
  url: string | null;
  /** Licence des données de cette fiche */
  license: string | null;
  /** Catégorie dans la source (NAF, tag OSM, catégorie Overture…) */
  category: string | null;
}

export interface SireneNafRule {
  /** Code NAF rév. 2 (« 59.20Z ») ; NAF 2025 dès que l'API l'accepte en filtre */
  code: string;
  label: string;
  entityType: string;
  /** Mots cherchés dans le nom ou l'adresse (une requête par mot) ; vide : tous les établissements du code */
  keywords: string[];
  enabled: boolean;
}

/** Mots d'une source pour chaque type d'établissement */
export type TermsByKind = Record<string, string[]>;

export interface SourcesConfig {
  /** Sources cochées par défaut pour une nouvelle recherche */
  enabled: Record<DiscoverySourceId, boolean>;
  /** Types de lieux cherchés dans Sirene, OpenStreetMap, Overture et Foursquare */
  placeKinds: Record<PlaceKindId, boolean>;
  /** Codes NAF ajoutés à la main, en plus des types de lieux cochés (réglages avancés) */
  sirene: { naf: SireneNafRule[]; maxPagesPerQuery: number };
  /**
   * Tags ajoutés à la main, en plus des types de lieux : sélecteurs Overpass « clé=valeur » ou « clé~expression » ;
   * studio=* suppose amenity=studio. Rangés par type d'établissement, comme les catégories plus bas.
   */
  osm: { tags: TermsByKind };
  /** Catégories Overture (taxonomy.primary) ajoutées à la main ; confiance minimale des fiches Overture (0 à 1) */
  overture: { categories: TermsByKind; minConfidence: number };
  /** Morceaux de libellés de catégories Foursquare (« Recording Studio ») ajoutés à la main */
  foursquare: { categories: TermsByKind };
  /** Plafond mensuel de requêtes Google (en dessous du quota gratuit de 1 000 du SKU Enterprise) */
  google: { monthlyCap: number };
  /** Durée de réutilisation des réponses des sources, en jours */
  cacheDays: number;
  /** Côté le plus long de la zone (degrés) au-delà duquel OSM, Overture et Foursquare ne sont pas interrogés */
  maxAreaDegrees: number;
}

export interface SourceAvailability {
  available: boolean;
  /** La clé d'API à ajouter, si c'est ce qui manque */
  missingKey?: string;
  /** Pourquoi la source n'est pas utilisable (clé absente, DuckDB indisponible…) */
  reason: string | null;
}

export interface SourcesStatus {
  availability: Record<DiscoverySourceId, SourceAvailability>;
  googleUsage: { month: string; used: number; cap: number; freeTier: number };
}

export interface SourcesSettingsResponse {
  config: SourcesConfig;
  defaults: SourcesConfig;
  /** Vrai si une configuration est enregistrée (sinon valeurs par défaut) */
  stored: boolean;
  status: SourcesStatus;
  /** Types de lieux proposés, avec leur correspondance dans chaque source */
  placeKinds: PlaceKindInfo[];
  /** Parmi eux, ceux que tu as écrits */
  ownTypes: BusinessType[];
  sources: SourceInfo[];
}

/** Zone d'une recherche, géocodée avec Nominatim (OpenStreetMap) */
export interface ResolvedArea {
  query: string;
  label: string;
  /** [ouest, sud, est, nord] en degrés */
  bbox: [number, number, number, number];
  countryCode: string | null;
  /** Départements français couverts (Sirene) */
  departements: string[];
  kind: string;
}

export interface SearchSourcesSelection {
  sources: Record<DiscoverySourceId, boolean>;
  /** Zone à géocoder à la place de la zone du plan (null : zone du plan) */
  areaQuery: string | null;
}

export interface SourceRunStat {
  source: FreeSourceId;
  /** ok : interrogée ; cached : réponse réutilisée ; skipped : non interrogée (raison) ; error */
  state: 'ok' | 'cached' | 'skipped' | 'error';
  /** Fiches reçues de la source */
  fetched: number;
  detail: string | null;
  at: string;
}

export interface SearchSourceStats {
  area: ResolvedArea | null;
  areaError: string | null;
  sources: SourceRunStat[];
  /** Réserve de candidats gratuits de la recherche, après fusion */
  pool: { total: number; waiting: number; inserted: number; filtered: number; duplicates: number };
  /** Candidats enrichis par Google pendant cette recherche */
  googleEnriched: number;
  updatedAt: string | null;
}

/**
 * Résultat de « Chercher aussi dans les sources ouvertes », POST /api/modules/find/sources/searches/:id/open-data : lieux
 * trouvés après fusion, et ce qu'ils sont devenus. Rien n'est vérifié ni payé.
 */
export interface OpenDataSummary {
  /** Lieux distincts trouvés (fiches des différentes sources fusionnées) */
  found: number;
  /** Déjà candidats de cette recherche : la source est ajoutée à leur fiche */
  matched: number;
  /** Nouveaux, en attente de vérification dans la réserve */
  waiting: number;
  /** Déjà dans les prospects, dans une autre recherche ou dans « Ne plus contacter » */
  elsewhere: number;
  /** Écartés d'office : fermés, hors zone, hors du type cherché, peu fiables */
  filtered: number;
  /** Zone introuvable : aucune source interrogée */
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
// Page « Sources » : GET /api/modules/find/sources/overview, en lecture seule. Ce que chaque connecteur a apporté, son état
// et ses limites ; les textes descriptifs (ce qu'il apporte, coût, licence) sont dans l'interface.

/**
 * connected : utilisable et coché par défaut ; disabled : utilisable mais pas coché par défaut ; missing_key : variable
 * d'environnement absente ; unavailable : indisponible pour une autre raison (DuckDB absent…)
 */
export type SourceConnectorState = 'connected' | 'disabled' | 'missing_key' | 'unavailable';

export interface SourceOverviewEntry {
  source: DiscoverySourceId;
  name: string;
  type: SourceType;
  finds: boolean;
  state: SourceConnectorState;
  /** Raison lisible quand la source n'est pas utilisable */
  stateDetail: string | null;
  /** Variable du .env qu'il faut ajouter (clé manquante) */
  missingEnv: string | null;
  enabledByDefault: boolean;
  /** Candidats de toutes les recherches que ce connecteur a trouvés (ou complétés, pour Google) */
  candidates: number;
  /** Parmi eux, ceux gardés comme prospects */
  accepted: number;
  /** Fiches de ce connecteur gardées dans notre base (source_records) ; null pour la recherche web IA */
  records: number | null;
  /** Dernière réponse reçue du connecteur (cache des requêtes ou dernier appel IA) */
  lastUsedAt: string | null;
}

export interface SourceOverviewSearch {
  id: number;
  prompt: string;
  createdAt: string;
  total: number;
  /** Candidats de la recherche par connecteur (un candidat trouvé par deux connecteurs compte pour les deux) */
  bySource: Record<DiscoverySourceId, number>;
}

export interface SourcesOverviewResponse {
  sources: SourceOverviewEntry[];
  /** Cinq dernières recherches */
  recentSearches: SourceOverviewSearch[];
  ai: {
    /** Fournisseur et modèle de la recherche web et de la vérification */
    search: ModelChoice;
    verification: ModelChoice;
    anthropicConfigured: boolean;
    openaiConfigured: boolean;
    /** Dépenses des recherches de prospects ce mois, tous fournisseurs */
    month: string;
    costUsd: number;
    calls: number;
    webSearches: number;
    budgetUsd: number;
    /** Prix d'une recherche web, en dollars, par fournisseur */
    webSearchUsd: Record<AiProvider, number>;
  };
  google: { month: string; used: number; cap: number; freeTier: number; enriched: number };
  cacheDays: number;
  maxAreaDegrees: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Écarts expliqués et consignes apprises : GET /api/modules/find/learning

/** Raisons rapides proposées quand tu écartes un candidat, dans l'ordre des touches 1 à 7 */
export const REJECT_REASONS = [
  { code: 'not_target', label: tr('Pas le genre de client que je cherche') },
  { code: 'closed', label: tr('Fermé / n’existe plus') },
  { code: 'too_big', label: tr('Trop grand ou chaîne') },
  { code: 'has_booking_tool', label: tr('A déjà un logiciel de réservation') },
  { code: 'out_of_area', label: tr('Hors zone') },
  { code: 'duplicate', label: tr('Doublon') },
  { code: 'other', label: tr('Autre') },
] as const;
export type RejectReasonCode = (typeof REJECT_REASONS)[number]['code'];
export const REJECT_REASON_CODES = REJECT_REASONS.map((reason) => reason.code) as [
  RejectReasonCode,
  ...RejectReasonCode[],
];

/** Raison donnée en écartant ; code null = « Passer » (écarté sans raison) */
export interface RejectReasonInput {
  code: RejectReasonCode | null;
  note: string | null;
}

/** Candidat tel qu'il était au moment de l'écart */
export interface RejectCandidateSnapshot {
  name: string;
  city: string | null;
  country: string | null;
  entityType: DiscoveryItem['entityType'];
  website: string | null;
  fitScore: number | null;
  /** Raison principale donnée par l'IA (fitReason, sinon la note de la découverte) */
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
  /** Candidat remis à valider ou gardé depuis : l'écart ne compte plus */
  withdrawnAt: string | null;
  /** Déjà envoyé à l'IA dans une mise à jour des consignes acceptée */
  processedAt: string | null;
}

export interface LearnedRule {
  id: number;
  text: string;
  enabled: boolean;
  origin: 'ai' | 'manual';
  /** Écarts dont la consigne est tirée */
  feedbackIds: number[];
  createdAt: string;
  updatedAt: string;
}

/** Consigne figée sur une recherche (texte au moment du lancement) */
export interface LearnedRuleSnapshot {
  id: number;
  text: string;
}

export type RuleChangeAction = 'keep' | 'update' | 'new' | 'remove';

/** Une ligne de la proposition de l'IA, à accepter ou ajuster avant d'enregistrer */
export interface RuleChange {
  action: RuleChangeAction;
  /** Consigne existante (keep, update, remove) ; null pour une nouvelle */
  ruleId: number | null;
  /** Texte proposé (pour remove : texte actuel) */
  text: string;
  /** Texte actuel, pour comparer (update, keep, remove) */
  previousText: string | null;
  feedbackIds: number[];
  /** Pourquoi, en une phrase */
  why: string;
}

export interface RuleProposal {
  changes: RuleChange[];
  summary: string;
  /** Écarts envoyés à l'IA : marqués comme traités quand tu acceptes la proposition */
  feedbackIds: number[];
  costUsd: number;
  provider: AiProvider;
  model: string;
  createdAt: string;
}

export interface LearningResponse {
  feedback: RejectFeedback[];
  rules: LearnedRule[];
  /** Écarts avec une raison, pas encore envoyés à l'IA ni retirés */
  unprocessed: number;
  /** Bandeau de suggestion (multiple de 10 atteint et pas masqué) ; null sinon */
  suggestion: number | null;
  /** Coût estimé de « Mettre à jour les consignes », en dollars */
  estimateUsd: number;
  model: ModelChoice;
  /** Dernière proposition de l'IA, pas encore acceptée ni abandonnée */
  proposal: RuleProposal | null;
}

/** Candidat d'une recherche gardé comme ce prospect : `lead.modules.find` */
export interface LeadOrigin {
  searchId: number;
  itemId: number;
  googleMapsUrl: string | null;
}
