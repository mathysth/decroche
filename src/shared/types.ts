/**
 * Types shared between the server and the interface of the prospecting tool. The server validates everything that comes
 * in with zod (src/server/…); the interface only imports types and constants from here.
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

/** Prospect follow-up stages, in journey order (option A: call first) */
export const LEAD_STATUSES = [
  'a_appeler',
  'pas_de_reponse',
  'rappeler',
  'interesse',
  'lien_envoye',
  'converti',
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
  converti: tr('Client converti'),
  pas_interesse: tr('Pas intéressé'),
  ne_plus_contacter: tr('Ne plus contacter'),
};

/** Outcome of a call, when adding a log entry */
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

/** State of a prospect's collection (site + Claude extraction) */
export const JOB_STATES = ['idle', 'queued', 'running', 'done', 'error'] as const;
export type JobState = (typeof JOB_STATES)[number];

/**
 * Texts generated for a prospect. The email sequence has four messages; “follow_up” (the old follow-up) becomes
 * follow-up 1, texts already saved stay valid.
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
  // Neutral: “after the call” only when we spoke (emailStepLabel)
  email_after_call: tr('Premier e-mail'),
  follow_up: tr('Relance 1'),
  follow_up_2: tr('Relance 2'),
  last_message: tr('Dernier message'),
};

/** Follow-up sequence emails, in sending order */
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

/** Three suggestions per email, written in a single call */
export const EMAIL_VARIANTS = ['short', 'warm', 'benefit'] as const;
export type EmailVariant = (typeof EMAIL_VARIANTS)[number];

export interface TextVariant {
  kind: EmailKind;
  variant: EmailVariant;
  subject: string;
  body: string;
  language: TextLanguage;
  generatedAt: string;
  /** Situation it was written for; null for an older text */
  context: EmailContext | null;
}

/** Outcome of a sequence email; any reply stops the sequence */
export const FOLLOW_UP_OUTCOMES = [
  'reply_positive',
  'meeting_booked',
  'reply_negative',
  'no_reply',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];

/** Next email of a prospect's sequence and its date (shown in the list and “To do today”) */
export interface NextFollowUp {
  kind: EmailKind;
  /** ISO date from which to send it */
  dueAt: string;
}

export interface FollowUpState {
  /**
   * not_started: the after-call email has not been sent; active: a follow-up is planned; finished: all four messages
   * are sent; stopped: an outcome was logged (reply, appointment…)
   */
  stage: 'not_started' | 'active' | 'finished' | 'stopped';
  next: NextFollowUp | null;
  /** Sending of the after-call email (day 0) */
  startedAt: string | null;
  /** Planned date of each email (null until the sequence has started) and send date */
  steps: { kind: EmailKind; dueAt: string | null; sentAt: string | null }[];
  stoppedAt: string | null;
  outcome: FollowUpOutcome | null;
}

export const DNC_KINDS = ['email', 'domain', 'phone', 'siret'] as const;
export type DncKind = (typeof DNC_KINDS)[number];

export type TextLanguage = 'fr' | 'en';

/** A room's rate as shown on the website (tax included), in cents: sent as `netPriceCents` */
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
  /** 0 = Sunday */
  weekday: number;
  startMin: number;
  endMin: number;
}

/** Record of a business: extracted by Claude, reread and corrected by hand */
export interface LeadRecord {
  /** Type of business (shared/trade.ts); null until known */
  activity: string | null;
  name: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  /** ISO 3166-1 alpha-2 code */
  country: string | null;
  phones: string[];
  emails: string[];
  contactName: string | null;
  siret: string | null;
  legalName: string | null;
  instagram: string | null;
  website: string | null;
  /** What the website advertises (Wi-Fi, parking…). Missing from older records Nothing ticked. */
  amenities?: string[];
  /** Smoking rule, if written on the website */
  smoking?: string | null;
  rooms: RecordRoom[];
  openingHours: RecordOpeningSlot[];
  studioPhotoUrls: string[];
  /** Fields added by modules: `<module>.<champ>` */
  custom?: Record<string, RecordFieldValue>;
  /** 0 à 1 */
  confidence: number;
  /** Missing or uncertain data */
  notes: string[];
}

export interface PhotoCandidate {
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  /** og:image, JSON-LD or img tag */
  source: 'og' | 'jsonld' | 'img';
  /**
   * Website page where the photo was found. Missing from older collections: we then only know it comes from their
   * website.
   */
  pageUrl?: string | null;
}

/** What the collection found on the website, apart from the page text */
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

/** Events in a prospect's log, besides calls */
export const LEAD_EVENT_KINDS = [
  // Email sequence sends and outcomes
  'email_sent',
  ...FOLLOW_UP_OUTCOMES,
  'follow_up_resumed',
  // Automatic sending and mailbox reading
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
  // Prospect assigned to an account
  'assigned',
  // Contacted again because their objection now has a solution
  'recontacted',
  // Outcome cancelled from the call session
  'action_undone',
  // Written in the conversation, a note for us and a message sent from a mail app
  'note',
  'status_note',
  'message_sent',
  // Past appointment, with what we took away from it
  'meeting_held',
  'meeting_missed',
] as const;
/** A module also logs its own, in its own words: its interface says how to display them */
export type LeadEventKind = (typeof LEAD_EVENT_KINDS)[number] | (string & {});

export interface LeadEvent {
  id: number;
  at: string;
  kind: LeadEventKind;
  detail: string | null;
  /** Account that acted; null: the tool itself (automatic sending, mailbox checks) */
  userName: string | null;
  /** The AI can read this line */
  includeInAi: boolean;
  /** Email sent: to whom, comma-separated; null before we kept it */
  recipients: string | null;
  /** Email sent from Décroche: whether they opened it; null for those sent from elsewhere */
  opens: EmailOpens | null;
}

/** An appointment to come, or past without anyone saying how it went. Entered by hand. */
export interface Meeting {
  id: number;
  at: string;
  /** Video call link, or address */
  place: string | null;
  /** With whom */
  contactName: string | null;
  note: string | null;
}
export const MEETING_STATUSES = ['planned', 'held', 'missed'] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export interface LeadSummary {
  id: number;
  name: string | null;
  /** Main website */
  website: string | null;
  /** Other websites: page on a competitor's site… */
  otherWebsites: string[];
  email: string | null;
  phone: string | null;
  city: string | null;
  /** Key of the displayed status (statuses managed by the admin) */
  status: string;
  /** Base status that carries the logic (stages, next action…), or `libre`: status with no effect */
  role: StatusRole;
  /** Their other statuses, true at the same time: “Not interested”, and also “Contacted by email” */
  alsoStatuses: string[];
  /** Tags set on the prospect */
  tagIds: number[];
  /** What we plan to sell them */
  salesPlan: SalesPlan | null;
  /** Planned callback */
  nextActionAt: string | null;
  /** Email to send, planned by hand: independent of the callback, both can coexist */
  emailDueAt: string | null;
  /** They received the link to what we made for them, whether interested or not. Null: not sent yet */
  linkSentAt: string | null;
  /** Planned appointments, closest first */
  meetings: Meeting[];
  /** Who each number or address belongs to (see contactKey) */
  contactNames: Record<string, string>;
  jobState: JobState;
  jobStep: string | null;
  jobError: string | null;
  updatedAt: string;
  /** Type according to the record (null until it exists) */
  activity: string | null;
  /** From the record: first photo, person to talk to, seats of the largest room */
  photo: string | null;
  contactName: string | null;
  capacity: number | null;
  /** Origin: “import csv”, “recherche: <prompt>”… */
  source: string | null;
  /** Date of the last call in the log */
  lastCallAt: string | null;
  /** Start of the last note, written after a call or in the conversation */
  lastNote: string | null;
  /** Last exchange: call, email sent or reply received */
  lastContactAt: string | null;
  /** 0–100 score from the prospect search that found them, if they come from one */
  fitScore: number | null;
  /** Next email follow-up, if a sequence is running */
  followUp: NextFollowUp | null;
  /** Email sequence stage, to state the next action in lists */
  followUpStage: FollowUpState['stage'];
  /** Journey: call first or email first */
  journey: Journey;
  /** State of the last automatic sequence, null without a sequence */
  autoSequence: SequenceStatus | null;
  /**
   * We wrote to them that day, and are waiting for their reply. Null: they replied, said no, or their file was closed
   */
  awaitingSince: string | null;
  /** The emails Décroche sent them, and whether they open them; null if there are none */
  sentEmails: SentEmails | null;
  /** Reply received by email and not yet handled */
  replyAt: string | null;
  /** Start of that reply */
  replyExcerpt: string | null;
  /** Account the prospect is assigned to */
  assignedUserId: number | null;
  assignedUserName: string | null;
  /** Simple values of each enabled module, for its columns */
  facts: Record<string, ModuleFacts>;
}

export interface CallLogEntry {
  id: number;
  at: string;
  outcome: CallOutcome;
  note: string | null;
  /** Account that logged the call */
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
  /** Chosen suggestion; null for an older text or the call script */
  variant: EmailVariant | null;
  /** Situation it was written for; null for an older text or the call script */
  context: EmailContext | null;
}

export interface LeadDetail extends LeadSummary {
  /** Data of each enabled module: read by its interface, with its own type */
  modules: Record<string, unknown>;
  notes: string | null;
  source: string | null;
  createdAt: string;
  record: LeadRecord | null;
  collection: CollectionSummary | null;
  siretCheck: SiretCheck | null;
  /** Their company and its published accounts; null until found or chosen */
  company: CompanyInfo | null;
  calls: CallLogEntry[];
  texts: GeneratedText[];
  /** The prospect's Claude cost, in dollars */
  costUsd: number;
  /** “Do not contact” reasons that affect this prospect */
  blockedBy: string[];
  /** Number to dial (E.164 if possible) and address to write to */
  phoneToCall: string | null;
  /** All known numbers, the first being `phoneToCall`; “Call” menu when there are several */
  phonesToCall: { dial: string; label: string }[];
  emailToWrite: string | null;
  /** All their addresses, the first being `emailToWrite` */
  emails: string[];
  /** Everything except calls: emails, notes, and what modules did */
  events: LeadEvent[];
  /** Three suggestions per sequence email */
  variants: TextVariant[];
  /** Full follow-up sequence (the summary only has the next follow-up) */
  sequence: FollowUpState;
  /** Sender shown in the email preview */
  senderName: string;
  /** Last sequence sent by the tool, if there is one */
  autoSequenceDetail: AutoSequenceView | null;
  /** At least one active sending mailbox: the “To send” queue is usable */
  automaticSending: boolean;
  /** Mailboxes we can write to them from here, the most logical first; empty: we go through their mail app */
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
  /** `id`: prospect already known */
  duplicates: { label: string; reason: string; id?: number }[];
  blocked: { label: string; reason: string }[];
  invalid: { label: string; reason: string }[];
}

/** This month's Claude budget, in dollars (the dollar is the reference currency) */
export interface BudgetSummary {
  month: string;
  spentUsd: number;
  budgetUsd: number;
  remainingUsd: number;
  calls: number;
  exhausted: boolean;
}

export interface AppSummary {
  /** All prospects, custom statuses included (`counts` does not have them) */
  total: number;
  budget: BudgetSummary;
  counts: Record<LeadStatus, number>;
  jobs: { running: number; queued: number };
  claudeConfigured: boolean;
  /** Automatic sending: emails to approve, replies to handle, test mode, pause */
  outbox: { pending: number; replies: number; dryRun: boolean; paused: boolean; mailboxes: number };
}

/** Claude spending for a calendar month (GET /api/summary/usage) */
export interface UsageMonth {
  /** « 2026-12 » */
  month: string;
  /** In dollars */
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
// Settings editable in the interface (settings table): GET / PUT /api/settings

export interface AppSettings {
  /** Cap on Claude spending per calendar month, in dollars */
  monthlyBudgetUsd: number;
  /** Default cap for a prospect search (tokens + web searches), in dollars */
  discoveryMaxUsdPerSearch: number;
  /** Dollar to euro conversion rate, used only if displayCurrency is EUR */
  usdToEur: number;
  /** Display currency for amounts: dollars (like the Anthropic console) or euros */
  displayCurrency: DisplayCurrency;
  /** Minimum score (0–100) for a candidate to be “qualified” */
  qualificationThreshold: number;
  /** Email sequence: days after the after-call email for follow-up 1, follow-up 2, the last one */
  followUpDays1: number;
  followUpDays2: number;
  lastMessageDays: number;
}

export interface SettingsResponse {
  values: AppSettings;
  /** Initial values (.env or defaults), used as long as nothing is saved */
  defaults: AppSettings;
  /** Settings saved in the database (the others have their initial value) */
  stored: (keyof AppSettings)[];
}

// ---------------------------------------------------------------------------------------------------------------------
// AI providers and models per task: GET / PUT /api/models

export const AI_PROVIDERS = ['claude', 'openai'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** Tasks that call a model: each has its provider and its model */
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
  /** Model identifier at the provider (claude-sonnet-5-5, gpt-5.5…) */
  model: string;
}

/** Model known to the price table (dollars per million tokens) */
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
  /** Initial values (.env or defaults, always Claude) */
  defaults: Record<AiTask, ModelChoice>;
  /** Tasks whose choice is saved in the database */
  stored: AiTask[];
  /** OPENAI_API_KEY present in .env: without it, OpenAI choices are disabled */
  openaiConfigured: boolean;
  catalog: ModelCatalogEntry[];
  /** Model suggested for each task when switching provider */
  suggested: Record<AiProvider, Record<AiTask, string>>;
  /** Price of a web search, in dollars, per provider */
  webSearchUsd: Record<AiProvider, number>;
}

/** Spending for a calendar month for a provider (GET /api/models/usage) */
export interface ProviderUsageMonth {
  month: string;
  provider: AiProvider;
  costUsd: number;
  calls: number;
  webSearches: number;
}

/** Cost of a prospect search for a provider */
export interface ProviderCost {
  provider: AiProvider;
  costUsd: number;
  calls: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Venue types, given by modules: `search.targets`

/**
 * Venue types searched for: each type maps, on the server side (searching module), to Sirene activity codes,
 * OpenStreetMap tags, and Overture and Foursquare categories.
 */
export type PlaceKindId = string;

/** A venue type and what it covers in each source */
export interface PlaceKindInfo {
  id: PlaceKindId;
  label: string;
  /** Examples, in one sentence */
  hint: string;
  entityType: string;
  /** Sirene activity codes; name words: only businesses whose name contains one of them */
  naf: { code: string; label: string; keywords: string[] }[];
  osm: string[];
  overture: string[];
  foursquare: string[];
  /** Words searched in names, when a database has nothing more precise above */
  words?: string[];
  /** Google Maps type, to better recognize the venue to complete */
  google?: string | null;
  enabledByDefault: boolean;
}
