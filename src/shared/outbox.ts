/**
 * Envoi automatique des e-mails de prospection : boîtes d'envoi Hostinger ou Google, file « À
 * envoyer », séquences envoyées seules après validation, lecture des réponses. Types partagés par le serveur et
 * l'interface.
 */
import { isEngaged, type StatusRole } from './statuses.js';
import { TEXT_KIND_LABELS, type CallOutcome, type EmailKind, type TextKind } from './types.js';
import { tr } from './i18n.js';

/**
 * Parcours d'un client. `call_first` : on appelle d'abord, la séquence d'e-mails suit un appel positif.
 * `email_requested` : au téléphone, il a demandé un e-mail. `email_first` : jamais eu au téléphone, la
 * séquence part d'abord ; sans réponse à la fin, on l'appelle. `form_first` : formulaire du site.
 */
export const JOURNEYS = ['call_first', 'email_requested', 'email_first', 'form_first'] as const;
export type Journey = (typeof JOURNEYS)[number];

/** Parcours possibles pour de nouveaux clients (import, recherche) : aucun n'a encore été appelé */
export const NEW_LEAD_JOURNEYS = ['call_first', 'email_first', 'form_first'] as const;

export const JOURNEY_LABELS: Record<Journey, string> = {
  call_first: tr('Appeler d’abord'),
  email_requested: tr('M’a demandé un e-mail'),
  email_first: tr('E-mail d’abord'),
  form_first: tr('Formulaire de contact'),
};

export const JOURNEY_HINTS: Record<(typeof NEW_LEAD_JOURNEYS)[number], string> = {
  call_first: tr('Les e-mails partent après un appel positif.'),
  email_first: tr('Les e-mails partent d’abord. Sans réponse, tu l’appelles.'),
  form_first: tr(
    'Un premier message à coller dans le formulaire de son site, puis des e-mails si tu as son adresse.',
  ),
};

/** Les mêmes, dits pour un client précis */
export const LEAD_JOURNEY_LABELS: Record<Journey, string> = {
  ...JOURNEY_LABELS,
  email_first: tr('Jamais eu au téléphone'),
};

/** Ce que le prospect sait de nous au moment du premier e-mail : décide de ce que l'IA écrit */
export const EMAIL_CONTEXTS = [
  'after_call',
  'email_requested',
  'first_contact',
  'contact_form',
] as const;
export type EmailContext = (typeof EMAIL_CONTEXTS)[number];

/** Le parcours choisi l'emporte sur les appels notés ; un appel sans réponse n'est pas un échange */
export function emailContextOf(lead: {
  journey: Journey;
  calls: readonly { outcome: CallOutcome }[];
}): EmailContext {
  if (lead.journey === 'form_first') return 'contact_form';
  if (lead.journey === 'email_first') return 'first_contact';
  if (lead.journey === 'email_requested') return 'email_requested';
  return lead.calls.some((call) => call.outcome !== 'pas_de_reponse')
    ? 'after_call'
    : 'first_contact';
}

/** L'e-mail suppose qu'on s'est parlé au téléphone */
export const spokeByPhone = (context: EmailContext) =>
  context === 'after_call' || context === 'email_requested';

/**
 * Texte rédigé pour une autre situation : il pourrait parler d'un appel qui n'a pas eu lieu, ou l'inverse. Sans
 * situation connue (texte d'avant), à relire dès qu'on ne s'est pas parlé.
 */
export function isWrittenForOtherContext(
  writtenFor: EmailContext | null,
  current: EmailContext,
): boolean {
  if (writtenFor === null) return !spokeByPhone(current);
  return writtenFor !== current && !(spokeByPhone(writtenFor) && spokeByPhone(current));
}

/** Aucun e-mail parti : la prochaine action est-elle d'écrire (plutôt que d'appeler) ? */
export function shouldWriteFirst(lead: {
  journey: Journey;
  role: StatusRole;
  linkSentAt?: string | null;
}): boolean {
  // Il a déjà le lien, envoyé d'une façon ou d'une autre
  if (lead.linkSentAt) return false;
  if (lead.role === 'interesse' || lead.role === 'lien_envoye') return true;
  if (lead.journey === 'call_first') return false;
  return (
    lead.role === 'a_appeler' ||
    lead.role === 'pas_de_reponse' ||
    // Il a demandé un e-mail : c'est ce qu'il attend, même si un rappel avait été noté
    (lead.journey === 'email_requested' && lead.role === 'rappeler')
  );
}

/**
 * Rappel prévu avec un prospect intéressé, qui passe avant l'e-mail. Pendant une séquence d'e-mails, il ne
 * passe devant que le jour venu.
 */
export function callsFirst(
  lead: { role: StatusRole; nextActionAt: string | null; emailing: boolean },
  now = new Date(),
): boolean {
  if (!isEngaged(lead.role) || !lead.nextActionAt) return false;
  if (!lead.emailing) return true;
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  return new Date(lead.nextActionAt).getTime() <= endOfToday.getTime();
}

/** Réglages de l'envoi automatique, modifiables dans « Données et budget » */
export interface SendingSettings {
  /** Tout envoi suspendu (la lecture des boîtes continue) */
  paused: boolean;
  /**
   * Mode essai : tout se passe comme pour de vrai (file, créneaux, journal) mais rien ne part. Une séquence garde le
   * mode qu'elle avait à sa validation.
   */
  dryRun: boolean;
  /** Fenêtre d'envoi, heure de Paris, « HH:MM » */
  windowStart: string;
  windowEnd: string;
  /** Plafond par jour et par boîte, appliqué aux nouvelles boîtes (chaque boîte garde le sien) */
  defaultDailyCap: number;
  /** Montée en charge : plafond des premiers jours ouvrés d'une boîte (5, 8, 11, 14, 17, 20 par défaut) */
  rampUp: number[];
  /** Écart minimal entre deux envois d'une même boîte, en minutes */
  minGapMinutes: number;
  /** Parcours « e-mail d'abord » : jours d'attente d'une réponse après le dernier message avant de passer à l'appel */
  replyWaitDays: number;
}

export const DEFAULT_SENDING_SETTINGS: SendingSettings = {
  paused: false,
  dryRun: true,
  windowStart: '09:00',
  windowEnd: '17:30',
  defaultDailyCap: 20,
  rampUp: [5, 8, 11, 14, 17, 20],
  minGapMinutes: 4,
  replyWaitDays: 4,
};

/** Fuseau des créneaux d'envoi (les prospects sont en France pour l'instant) */
export const SENDING_TIME_ZONE = 'Europe/Paris';

/** D'où viennent les boîtes : serveurs, et s'ils rangent seuls une copie dans « Messages envoyés » */
export const MAILBOX_PROVIDERS = {
  hostinger: {
    label: 'Hostinger',
    smtp: 'smtp.hostinger.com',
    imap: 'imap.hostinger.com',
    keepsSent: false,
  },
  google: { label: 'Google', smtp: 'smtp.gmail.com', imap: 'imap.gmail.com', keepsSent: true },
} as const;
export type MailboxProvider = keyof typeof MAILBOX_PROVIDERS;

/** Boîte d'envoi telle que l'interface la voit : jamais son mot de passe */
export interface MailboxView {
  id: number;
  provider: MailboxProvider;
  address: string;
  /** Adresse de connexion, quand `address` est un alias */
  login: string | null;
  /** La personne connectée écrit de cette adresse par défaut */
  preferred: boolean;
  displayName: string;
  dailyCap: number;
  active: boolean;
  /** Dernier changement du mot de passe d'application (affiché « •••• modifié le … ») */
  passwordUpdatedAt: string;
  /** Premier jour d'envoi par l'outil : base de la montée en charge */
  startedAt: string;
  /** Plafond du jour, montée en charge comprise */
  capToday: number;
  sentToday: number;
  scheduledToday: number;
  lastCheck: { at: string; ok: boolean; message: string | null } | null;
  lastPoll: { at: string; ok: boolean; message: string | null } | null;
  createdAt: string;
}

/** Signature d'une boîte, en HTML ; vide s'il n'y en a pas */
export interface MailboxSignature {
  html: string;
}

/** États d'un e-mail de la file */
export const OUTGOING_STATUSES = [
  'pending_approval',
  'scheduled',
  'sending',
  'sent',
  'failed',
  'canceled',
] as const;
export type OutgoingStatus = (typeof OUTGOING_STATUSES)[number];

/** États d'une séquence automatique */
export const SEQUENCE_STATUSES = [
  'pending_approval',
  'active',
  'finished',
  'stopped',
  'canceled',
] as const;
export type SequenceStatus = (typeof SEQUENCE_STATUSES)[number];

/** Raisons de l'arrêt d'une séquence */
export const STOP_REASONS = [
  'replied',
  'unsubscribed',
  'bounced',
  'do_not_contact',
  'lead_closed',
  'manual',
  'failed',
  'mailbox_removed',
] as const;
export type StopReason = (typeof STOP_REASONS)[number];

export const STOP_REASON_LABELS: Record<StopReason, string> = {
  replied: tr('le prospect a répondu'),
  unsubscribed: tr('le prospect a répondu « stop »'),
  bounced: tr('adresse invalide (rebond)'),
  do_not_contact: tr('prospect dans « Ne plus contacter »'),
  lead_closed: tr('prospect clos (repris, pas intéressé…)'),
  manual: tr('arrêtée à la main'),
  failed: tr('échec d’envoi'),
  mailbox_removed: tr('boîte d’envoi supprimée'),
};

/** Séquence automatique d'un prospect, vue depuis sa fiche */
export interface AutoSequenceView {
  id: number;
  status: SequenceStatus;
  dryRun: boolean;
  /** On saura s'il ouvre les e-mails pas encore partis */
  trackOpens: boolean;
  mailbox: { id: number; address: string } | null;
  approvedAt: string | null;
  startedAt: string | null;
  stoppedAt: string | null;
  stopReason: StopReason | null;
  finishedAt: string | null;
  /** Prochain envoi programmé */
  next: { step: EmailKind; scheduledFor: string } | null;
  emails: OutgoingEmailView[];
}

export interface OutgoingEmailView {
  id: number;
  sequenceId: number;
  leadId: number;
  leadName: string;
  step: EmailKind;
  status: OutgoingStatus;
  mailbox: { id: number; address: string } | null;
  to: string;
  /** Objet envoyé, ou objet actuel de l'e-mail choisi tant qu'il n'est pas parti */
  subject: string;
  scheduledFor: string | null;
  sentAt: string | null;
  dryRun: boolean;
  error: string | null;
  createdAt: string;
}

/** Page « À envoyer » */
export interface OutboxResponse {
  settings: SendingSettings;
  /** MAILBOX_ENCRYPTION_KEY présente et valable : on peut ajouter des boîtes */
  encryptionReady: boolean;
  mailboxes: MailboxView[];
  pending: OutgoingEmailView[];
  scheduled: OutgoingEmailView[];
  /** Derniers envois, échecs et annulations (50 au plus) */
  recent: OutgoingEmailView[];
}

export interface OutboxReport {
  done: number[];
  skipped: { id: number; reason: string }[];
}

/** Résultat de « Tester la boîte » */
export interface MailboxTestResult {
  smtp: { ok: boolean; message: string };
  imap: { ok: boolean; message: string };
}

/** Résultat d'une relève des boîtes */
export interface PollReport {
  mailboxes: number;
  messages: number;
  replies: number;
  unsubscribes: number;
  bounces: number;
  errors: string[];
}

/** Nom affiché d'une étape : le premier e-mail n'est « après l'appel » que si on s'est parlé */
export function emailStepLabel(
  kind: TextKind,
  lead: { journey: Journey; calls: readonly { outcome: CallOutcome }[] },
): string {
  if (kind !== 'email_after_call') return TEXT_KIND_LABELS[kind];
  const context = emailContextOf(lead);
  if (context === 'contact_form') return tr('Message du formulaire');
  return spokeByPhone(context) ? tr('E-mail après l’appel') : TEXT_KIND_LABELS.email_after_call;
}
