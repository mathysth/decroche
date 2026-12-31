/**
 * Types partagés entre le serveur et l'interface de l'outil de prospection. Le serveur valide tout ce qui
 * entre avec zod (src/server/…) ; l'interface n'importe que des types et des constantes d'ici.
 */

import type { CompanyInfo } from './company.js';
import type { EmailOpens, SentEmails } from './email-tracking.js';
import type { SalesPlan } from './sales.js';
import type { DisplayCurrency } from './money.js';
import type { AutoSequenceView, EmailContext, Journey, SequenceStatus } from './outbox.js';
import type { StatusRole } from './statuses.js';
import type { RecordFieldValue } from './trade.js';
import type { ModuleFacts } from './modules.js';
import { tr } from './i18n.js';

/** Étapes du suivi d'un prospect, dans l'ordre du parcours (option A : appeler d'abord) */
export const LEAD_STATUSES = [
  'a_appeler',
  'pas_de_reponse',
  'rappeler',
  'interesse',
  'lien_envoye',
  'compte_repris',
  'pas_interesse',
  'ne_plus_contacter',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  a_appeler: tr('À appeler'),
  pas_de_reponse: tr('Appelé (pas de réponse)'),
  rappeler: tr('Rappeler le…'),
  interesse: tr('Intéressé'),
  lien_envoye: tr('Contacté par e-mail'),
  compte_repris: tr('Client gagné'),
  pas_interesse: tr('Pas intéressé'),
  ne_plus_contacter: tr('Ne plus contacter'),
};

/** Issue d'un appel, à l'ajout d'une entrée au journal */
export const CALL_OUTCOMES = [
  'pas_de_reponse',
  'rappeler',
  'interesse',
  'pas_interesse',
  'autre',
] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  pas_de_reponse: tr('Pas de réponse'),
  rappeler: tr('À rappeler'),
  interesse: tr('Intéressé'),
  pas_interesse: tr('Pas intéressé'),
  autre: tr('Autre'),
};

/** État de la collecte (site + extraction Claude) d'un prospect */
export const JOB_STATES = ['idle', 'queued', 'running', 'done', 'error'] as const;
export type JobState = (typeof JOB_STATES)[number];

/**
 * Textes générés pour un prospect. La séquence d'e-mails compte quatre messages ; « follow_up » (la relance
 * d'avant) devient la relance 1, les textes déjà enregistrés restent valides.
 */
export const TEXT_KINDS = [
  'call_script',
  'email_after_call',
  'follow_up',
  'follow_up_2',
  'last_message',
] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

export const TEXT_KIND_LABELS: Record<TextKind, string> = {
  call_script: tr("Script d'appel"),
  // Neutre : « après l'appel » seulement quand on s'est parlé (emailStepLabel)
  email_after_call: tr('Premier e-mail'),
  follow_up: tr('Relance 1'),
  follow_up_2: tr('Relance 2'),
  last_message: tr('Dernier message'),
};

/** E-mails de la séquence de suivi, dans l'ordre d'envoi */
export const EMAIL_KINDS = [
  'email_after_call',
  'follow_up',
  'follow_up_2',
  'last_message',
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export function isEmailKind(kind: TextKind): kind is EmailKind {
  return (EMAIL_KINDS as readonly string[]).includes(kind);
}

/** Trois propositions par e-mail, rédigées en un seul appel */
export const EMAIL_VARIANTS = ['short', 'warm', 'benefit'] as const;
export type EmailVariant = (typeof EMAIL_VARIANTS)[number];

export interface TextVariant {
  kind: EmailKind;
  variant: EmailVariant;
  subject: string;
  body: string;
  language: TextLanguage;
  generatedAt: string;
  /** Situation pour laquelle il a été rédigé ; null pour un texte d'avant */
  context: EmailContext | null;
}

/** Issue d'un e-mail de la séquence ; toute réponse arrête la séquence */
export const FOLLOW_UP_OUTCOMES = [
  'reply_positive',
  'meeting_booked',
  'reply_negative',
  'no_reply',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];

/** Prochain e-mail de la séquence d'un prospect et sa date (affiché dans la liste et « À faire aujourd'hui ») */
export interface NextFollowUp {
  kind: EmailKind;
  /** Date ISO à partir de laquelle l'envoyer */
  dueAt: string;
}

export interface FollowUpState {
  /**
   * not_started : l'e-mail après l'appel n'est pas parti ; active : une relance est prévue ; finished : les quatre
   * messages sont partis ; stopped : une issue a été notée (réponse, rendez-vous…)
   */
  stage: 'not_started' | 'active' | 'finished' | 'stopped';
  next: NextFollowUp | null;
  /** Envoi de l'e-mail après l'appel (jour 0) */
  startedAt: string | null;
  /** Date prévue de chaque e-mail (null tant que la séquence n'a pas commencé) et date d'envoi */
  steps: { kind: EmailKind; dueAt: string | null; sentAt: string | null }[];
  stoppedAt: string | null;
  outcome: FollowUpOutcome | null;
}

export const DNC_KINDS = ['email', 'domain', 'phone', 'siret'] as const;
export type DncKind = (typeof DNC_KINDS)[number];

export type TextLanguage = 'fr' | 'en';

/** Tarif d'une salle tel qu'affiché sur le site (TTC), en centimes : envoyé comme `netPriceCents` */
export interface RecordPrice {
  label: string;
  durationMin: number | null;
  priceCents: number;
}

export interface RecordRoom {
  name: string;
  capacity: number | null;
  surfaceM2: number | null;
  equipment: string[];
  prices: RecordPrice[];
  photoUrls: string[];
}

export interface RecordOpeningSlot {
  /** 0 = dimanche */
  weekday: number;
  startMin: number;
  endMin: number;
}

/** Fiche d'un établissement : extraite par Claude, relue et corrigée à la main */
export interface LeadRecord {
  /** Type d'établissement (shared/trade.ts) ; null tant qu'on ne sait pas */
  activity: string | null;
  name: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  /** Code ISO 3166-1 alpha-2 */
  country: string | null;
  phones: string[];
  emails: string[];
  contactName: string | null;
  siret: string | null;
  legalName: string | null;
  instagram: string | null;
  website: string | null;
  /** Ce que le site annonce (Wi-Fi, parking…). Absent des fiches d'avant Rien de coché. */
  amenities?: string[];
  /** Règle sur le tabac, si elle est écrite sur le site */
  smoking?: string | null;
  rooms: RecordRoom[];
  openingHours: RecordOpeningSlot[];
  studioPhotoUrls: string[];
  /** Champs ajoutés par les modules : `<module>.<champ>` */
  custom?: Record<string, RecordFieldValue>;
  /** 0 à 1 */
  confidence: number;
  /** Données manquantes ou incertaines */
  notes: string[];
}

export interface PhotoCandidate {
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  /** og:image, JSON-LD ou balise img */
  source: 'og' | 'jsonld' | 'img';
  /**
   * Page du site où la photo a été trouvée. Absente des collectes d'avant : on sait alors seulement qu'elle
   * vient de leur site.
   */
  pageUrl?: string | null;
}

/** Ce que la collecte a trouvé sur le site, hors texte des pages */
export interface CollectionSummary {
  pages: { url: string; title: string | null; chars: number }[];
  emails: string[];
  phones: string[];
  photos: PhotoCandidate[];
  errors: string[];
}

export interface SiretCheck {
  query: string;
  found: boolean;
  siren: string | null;
  siret: string | null;
  officialName: string | null;
  address: string | null;
  naf: string | null;
  status: 'active' | 'closed' | 'unknown';
  mismatches: string[];
  checkedAt: string;
  error: string | null;
}

/** Événements du journal d'un prospect, en plus des appels */
export const LEAD_EVENT_KINDS = [
  // Envois et issues de la séquence d'e-mails
  'email_sent',
  ...FOLLOW_UP_OUTCOMES,
  'follow_up_resumed',
  // Envoi automatique et lecture des boîtes
  'sequence_queued',
  'sequence_approved',
  'sequence_stopped',
  'sequence_finished',
  'email_dry_run',
  'email_failed',
  'email_reply',
  'email_unsubscribe',
  'email_bounced',
  'email_auto_reply',
  'reply_handled',
  // Prospect attribué à un compte
  'assigned',
  // Recontacté parce que son objection a maintenant une solution
  'recontacted',
  // Issue annulée depuis la session d'appels
  'action_undone',
  // Écrits dans la conversation, une note pour nous et un message parti d'une messagerie
  'note',
  'status_note',
  'message_sent',
  // Rendez-vous passé, avec ce qu'on en a retenu
  'meeting_held',
  'meeting_missed',
] as const;
/** Un module note aussi les siens, avec ses propres mots : son interface dit comment les afficher */
export type LeadEventKind = (typeof LEAD_EVENT_KINDS)[number] | (string & {});

export interface LeadEvent {
  id: number;
  at: string;
  kind: LeadEventKind;
  detail: string | null;
  /** Compte qui a agi ; null : l'outil lui-même (envoi automatique, relève des boîtes) */
  userName: string | null;
  /** L'IA peut lire cette ligne */
  includeInAi: boolean;
  /** E-mail parti : à qui, séparés par des virgules ; null avant qu'on le garde */
  recipients: string | null;
  /** E-mail parti de Décroche : est-ce qu'il l'a ouvert ; null pour ceux partis d'ailleurs */
  opens: EmailOpens | null;
}

/** Un rendez-vous à venir, ou passé sans qu'on ait dit comment il s'est passé. Rentré à la main. */
export interface Meeting {
  id: number;
  at: string;
  /** Lien de la visio, ou adresse */
  place: string | null;
  /** Avec qui */
  contactName: string | null;
  note: string | null;
}
export const MEETING_STATUSES = ['planned', 'held', 'missed'] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export interface LeadSummary {
  id: number;
  name: string | null;
  /** Site principal */
  website: string | null;
  /** Autres sites : page chez un concurrent… */
  otherWebsites: string[];
  email: string | null;
  phone: string | null;
  city: string | null;
  /** Clé du statut affiché (statuts gérés par l'admin) */
  status: string;
  /** Statut de base qui porte la logique (étapes, prochaine action…), ou `libre` : statut sans effet */
  role: StatusRole;
  /** Ses autres statuts, vrais en même temps : « Pas intéressé », et aussi « Contacté par e-mail » */
  alsoStatuses: string[];
  /** Tags posés sur le prospect */
  tagIds: number[];
  /** Ce qu'on compte lui vendre */
  salesPlan: SalesPlan | null;
  /** Rappel prévu */
  nextActionAt: string | null;
  /** E-mail à envoyer, prévu à la main : indépendant du rappel, les deux peuvent coexister */
  emailDueAt: string | null;
  /** Il a reçu le lien de ce qu'on a fait pour lui, qu'il soit intéressé ou pas. Null : pas encore envoyé */
  linkSentAt: string | null;
  /** Rendez-vous prévus, le plus proche d'abord */
  meetings: Meeting[];
  /** À qui est chaque numéro ou adresse (voir contactKey) */
  contactNames: Record<string, string>;
  jobState: JobState;
  jobStep: string | null;
  jobError: string | null;
  updatedAt: string;
  /** Type d'après la fiche (null tant qu'elle n'existe pas) */
  activity: string | null;
  /** D'après la fiche : première photo, personne à qui parler, places de la plus grande salle */
  photo: string | null;
  contactName: string | null;
  capacity: number | null;
  /** Origine : « import csv », « recherche: <prompt> »… */
  source: string | null;
  /** Date du dernier appel du journal */
  lastCallAt: string | null;
  /** Début de la dernière note, écrite après un appel ou dans la conversation */
  lastNote: string | null;
  /** Dernier échange : appel, e-mail parti ou réponse reçue */
  lastContactAt: string | null;
  /** Score 0–100 de la recherche de prospects qui l'a trouvé, s'il en vient */
  fitScore: number | null;
  /** Prochaine relance par e-mail, si une séquence est en cours */
  followUp: NextFollowUp | null;
  /** Étape de la séquence d'e-mails, pour dire la prochaine action dans les listes */
  followUpStage: FollowUpState['stage'];
  /** Parcours : appeler d'abord ou e-mail d'abord */
  journey: Journey;
  /** État de la dernière séquence automatique, null sans séquence */
  autoSequence: SequenceStatus | null;
  /** On lui a écrit ce jour-là, et on attend sa réponse. Null : il a répondu, dit non, ou on a fermé son dossier */
  awaitingSince: string | null;
  /** Les e-mails que Décroche lui a envoyés, et s'il les ouvre ; null s'il n'y en a pas */
  sentEmails: SentEmails | null;
  /** Réponse reçue par e-mail et pas encore traitée */
  replyAt: string | null;
  /** Début de cette réponse */
  replyExcerpt: string | null;
  /** Compte auquel le prospect est attribué */
  assignedUserId: number | null;
  assignedUserName: string | null;
  /** Valeurs simples de chaque module allumé, pour ses colonnes */
  facts: Record<string, ModuleFacts>;
}

export interface CallLogEntry {
  id: number;
  at: string;
  outcome: CallOutcome;
  note: string | null;
  /** Compte qui a noté l'appel */
  userName: string | null;
}

export interface GeneratedText {
  kind: TextKind;
  subject: string | null;
  body: string;
  language: TextLanguage;
  generatedAt: string;
  edited: boolean;
  sentAt: string | null;
  /** Proposition choisie ; null pour un texte d'avant ou le script d'appel */
  variant: EmailVariant | null;
  /** Situation pour laquelle il a été rédigé ; null pour un texte d'avant ou le script d'appel */
  context: EmailContext | null;
}

export interface LeadDetail extends LeadSummary {
  /** Données de chaque module allumé : lues par son interface, avec son propre type */
  modules: Record<string, unknown>;
  notes: string | null;
  source: string | null;
  createdAt: string;
  record: LeadRecord | null;
  collection: CollectionSummary | null;
  siretCheck: SiretCheck | null;
  /** Son entreprise et ses comptes publiés ; null tant qu'elle n'est pas trouvée ou choisie */
  company: CompanyInfo | null;
  calls: CallLogEntry[];
  texts: GeneratedText[];
  /** Coût Claude du prospect, en dollars */
  costUsd: number;
  /** Raisons de « ne plus contacter » qui touchent ce prospect */
  blockedBy: string[];
  /** Numéro à composer (E.164 si possible) et adresse à qui écrire */
  phoneToCall: string | null;
  /** Tous les numéros connus, le premier étant `phoneToCall` ; menu « Appeler » quand il y en a plusieurs */
  phonesToCall: { dial: string; label: string }[];
  emailToWrite: string | null;
  /** Toutes ses adresses, la première étant `emailToWrite` */
  emails: string[];
  /** Tout sauf les appels : e-mails, notes, et ce que les modules ont fait */
  events: LeadEvent[];
  /** Trois propositions par e-mail de la séquence */
  variants: TextVariant[];
  /** Séquence de relances complète (le résumé n'a que la prochaine relance) */
  sequence: FollowUpState;
  /** Expéditeur affiché dans l'aperçu des e-mails */
  senderName: string;
  /** Dernière séquence envoyée par l'outil, s'il y en a une */
  autoSequenceDetail: AutoSequenceView | null;
  /** Au moins une boîte d'envoi active : la file « À envoyer » est utilisable */
  automaticSending: boolean;
  /** Boîtes d'où on peut lui écrire d'ici, la plus logique d'abord ; vide : on passe par sa messagerie */
  sendFrom: { id: number; address: string; displayName: string }[];
}

export interface DncEntry {
  id: number;
  kind: DncKind;
  value: string;
  reason: string | null;
  createdAt: string;
}

export interface ImportRow {
  name?: string | null;
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  notes?: string | null;
}

export interface ImportReport {
  created: { id: number; label: string }[];
  /** `id` : prospect déjà connu */
  duplicates: { label: string; reason: string; id?: number }[];
  blocked: { label: string; reason: string }[];
  invalid: { label: string; reason: string }[];
}

/** Budget Claude du mois, en dollars (le dollar est la monnaie de référence) */
export interface BudgetSummary {
  month: string;
  spentUsd: number;
  budgetUsd: number;
  remainingUsd: number;
  calls: number;
  exhausted: boolean;
}

export interface AppSummary {
  /** Tous les prospects, statuts libres compris (`counts` ne les a pas) */
  total: number;
  budget: BudgetSummary;
  counts: Record<LeadStatus, number>;
  jobs: { running: number; queued: number };
  claudeConfigured: boolean;
  /** Envoi automatique : e-mails à valider, réponses à traiter, mode essai, pause */
  outbox: { pending: number; replies: number; dryRun: boolean; paused: boolean; mailboxes: number };
}

/** Dépenses Claude d'un mois civil (GET /api/summary/usage) */
export interface UsageMonth {
  /** « 2026-12 » */
  month: string;
  /** En dollars */
  costUsd: number;
  calls: number;
  webSearches: number;
}

export interface BackupFile {
  name: string;
  size: number;
  createdAt: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Réglages modifiables dans l'interface (table settings) : GET / PUT /api/settings

export interface AppSettings {
  /** Plafond des dépenses Claude par mois civil, en dollars */
  monthlyBudgetUsd: number;
  /** Plafond par défaut d'une recherche de prospects (jetons + recherches web), en dollars */
  discoveryMaxUsdPerSearch: number;
  /** Taux de conversion des dollars en euros, utilisé seulement si displayCurrency vaut EUR */
  usdToEur: number;
  /** Monnaie d'affichage des montants : dollars (comme la console Anthropic) ou euros */
  displayCurrency: DisplayCurrency;
  /** Score minimal (0–100) pour qu'un candidat soit « qualifié » */
  qualificationThreshold: number;
  /** Séquence d'e-mails : jours après l'e-mail après l'appel pour la relance 1, la relance 2, le dernier */
  followUpDays1: number;
  followUpDays2: number;
  lastMessageDays: number;
}

export interface SettingsResponse {
  values: AppSettings;
  /** Valeurs initiales (.env ou valeurs par défaut), utilisées tant que rien n'est enregistré */
  defaults: AppSettings;
  /** Réglages enregistrés dans la base (les autres valent leur valeur initiale) */
  stored: (keyof AppSettings)[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Fournisseurs d'IA et modèles par tâche : GET / PUT /api/models

export const AI_PROVIDERS = ['claude', 'openai'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** Tâches qui appellent un modèle : chacune a son fournisseur et son modèle */
export const AI_TASKS = [
  'extraction',
  'writing',
  'discoveryPlan',
  'discoverySearch',
  'verification',
  'learning',
] as const;
export type AiTask = (typeof AI_TASKS)[number];

export interface ModelChoice {
  provider: AiProvider;
  /** Identifiant du modèle chez le fournisseur (claude-sonnet-5-5, gpt-5.5…) */
  model: string;
}

/** Modèle connu de la table des prix (dollars par million de jetons) */
export interface ModelCatalogEntry {
  provider: AiProvider;
  model: string;
  label: string;
  inputUsd: number;
  cachedInputUsd: number;
  outputUsd: number;
}

export interface ModelSettingsResponse {
  values: Record<AiTask, ModelChoice>;
  /** Valeurs initiales (.env ou valeurs par défaut, toujours Claude) */
  defaults: Record<AiTask, ModelChoice>;
  /** Tâches dont le choix est enregistré dans la base */
  stored: AiTask[];
  /** OPENAI_API_KEY présente dans le .env : sans elle, les choix OpenAI sont désactivés */
  openaiConfigured: boolean;
  catalog: ModelCatalogEntry[];
  /** Modèle proposé pour chaque tâche quand on change de fournisseur */
  suggested: Record<AiProvider, Record<AiTask, string>>;
  /** Prix d'une recherche web, en dollars, par fournisseur */
  webSearchUsd: Record<AiProvider, number>;
}

/** Dépenses d'un mois civil pour un fournisseur (GET /api/models/usage) */
export interface ProviderUsageMonth {
  month: string;
  provider: AiProvider;
  costUsd: number;
  calls: number;
  webSearches: number;
}

/** Coût d'une recherche de prospects pour un fournisseur */
export interface ProviderCost {
  provider: AiProvider;
  costUsd: number;
  calls: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Types de lieux, donnés par les modules : `search.targets`

/**
 * Types de lieux cherchés : chaque type correspond, côté serveur (module qui cherche), à des codes
 * d'activité Sirene, des tags OpenStreetMap et des catégories Overture et Foursquare.
 */
export type PlaceKindId = string;

/** Un type de lieu et ce qu'il recouvre dans chaque source  */
export interface PlaceKindInfo {
  id: PlaceKindId;
  label: string;
  /** Exemples, en une phrase */
  hint: string;
  entityType: string;
  /** Codes d'activité Sirene ; mots du nom : seuls les établissements dont le nom contient l'un d'eux */
  naf: { code: string; label: string; keywords: string[] }[];
  osm: string[];
  overture: string[];
  foursquare: string[];
  /** Mots cherchés dans les noms, quand une base n'a rien de plus précis ci-dessus */
  words?: string[];
  /** Type de Google Maps, pour mieux reconnaître le lieu à compléter */
  google?: string | null;
  enabledByDefault: boolean;
}
