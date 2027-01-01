/**
 * Automatic sending of prospecting emails: Hostinger or Google sending mailboxes, “To send” queue, sequences sent on
 * their own after approval, reading of replies. Types shared by the server and the interface.
 */
import { isEngaged, type StatusRole } from './statuses.js';
import { TEXT_KIND_LABELS, type CallOutcome, type EmailKind, type TextKind } from './types.js';
import { tr } from './i18n.js';

/**
 * A client's journey. `call_first`: we call first, the email sequence follows a positive call. `email_requested`: on
 * the phone, they asked for an email. `email_first`: never reached by phone, the sequence goes first; with no reply at
 * the end, we call them. `form_first`: website form.
 */
export const JOURNEYS = ['call_first', 'email_requested', 'email_first', 'form_first'] as const;
export type Journey = (typeof JOURNEYS)[number];

/** Possible journeys for new clients (import, search): none has been called yet */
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

/** The same ones, worded for a specific client */
export const LEAD_JOURNEY_LABELS: Record<Journey, string> = {
  ...JOURNEY_LABELS,
  email_first: tr('Jamais eu au téléphone'),
};

/** What the prospect knows about us at the time of the first email: decides what the AI writes */
export const EMAIL_CONTEXTS = [
  'after_call',
  'email_requested',
  'first_contact',
  'contact_form',
] as const;
export type EmailContext = (typeof EMAIL_CONTEXTS)[number];

/** The chosen journey wins over the logged calls; an unanswered call is not an exchange */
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

/** The email assumes we spoke on the phone */
export const spokeByPhone = (context: EmailContext) =>
  context === 'after_call' || context === 'email_requested';

/**
 * Text written for another situation: it could mention a call that never happened, or the reverse. With no known
 * situation (older text), to be reread as soon as we have not spoken.
 */
export function isWrittenForOtherContext(
  writtenFor: EmailContext | null,
  current: EmailContext,
): boolean {
  if (writtenFor === null) return !spokeByPhone(current);
  return writtenFor !== current && !(spokeByPhone(writtenFor) && spokeByPhone(current));
}

/** No email sent yet: is the next action to write (rather than call)? */
export function shouldWriteFirst(lead: {
  journey: Journey;
  role: StatusRole;
  linkSentAt?: string | null;
}): boolean {
  // They already have the link, sent one way or another
  if (lead.linkSentAt) return false;
  if (lead.role === 'interesse' || lead.role === 'lien_envoye') return true;
  if (lead.journey === 'call_first') return false;
  return (
    lead.role === 'a_appeler' ||
    lead.role === 'pas_de_reponse' ||
    // They asked for an email: that is what they expect, even if a callback was noted
    (lead.journey === 'email_requested' && lead.role === 'rappeler')
  );
}

/**
 * Callback planned with an interested prospect, which comes before the email. During an email sequence, it only goes
 * first once the day has come.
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

/** Automatic sending settings, editable in “Data and budget” */
export interface SendingSettings {
  /** All sending paused (mailboxes are still read) */
  paused: boolean;
  /**
   * Test mode: everything happens as for real (queue, slots, log) but nothing is sent. A sequence keeps the mode it had
   * when it was approved.
   */
  dryRun: boolean;
  /** Sending window, Paris time, “HH:MM” */
  windowStart: string;
  windowEnd: string;
  /** Cap per day and per mailbox, applied to new mailboxes (each mailbox keeps its own) */
  defaultDailyCap: number;
  /** Warm-up: cap for a mailbox's first business days (5, 8, 11, 14, 17, 20 by default) */
  rampUp: number[];
  /** Minimum gap between two sends from the same mailbox, in minutes */
  minGapMinutes: number;
  /** “Email first” journey: days to wait for a reply after the last message before moving to the call */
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

/** Time zone of the sending slots (prospects are in France for now) */
export const SENDING_TIME_ZONE = 'Europe/Paris';

/** Where mailboxes come from: servers, and whether they file a copy in “Sent” on their own */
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

/** Sending mailbox as the interface sees it: never its password */
export interface MailboxView {
  id: number;
  provider: MailboxProvider;
  address: string;
  /** Login address, when `address` is an alias */
  login: string | null;
  /** The signed-in person writes from this address by default */
  preferred: boolean;
  displayName: string;
  dailyCap: number;
  active: boolean;
  /** Last change of the app password (shown as “•••• changed on …”) */
  passwordUpdatedAt: string;
  /** First day of sending through the tool: basis for the warm-up */
  startedAt: string;
  /** Today's cap, warm-up included */
  capToday: number;
  sentToday: number;
  scheduledToday: number;
  lastCheck: { at: string; ok: boolean; message: string | null } | null;
  lastPoll: { at: string; ok: boolean; message: string | null } | null;
  createdAt: string;
}

/** A mailbox's signature, in HTML; empty if there is none */
export interface MailboxSignature {
  html: string;
}

/** States of a queued email */
export const OUTGOING_STATUSES = [
  'pending_approval',
  'scheduled',
  'sending',
  'sent',
  'failed',
  'canceled',
] as const;
export type OutgoingStatus = (typeof OUTGOING_STATUSES)[number];

/** States of an automatic sequence */
export const SEQUENCE_STATUSES = [
  'pending_approval',
  'active',
  'finished',
  'stopped',
  'canceled',
] as const;
export type SequenceStatus = (typeof SEQUENCE_STATUSES)[number];

/** Reasons a sequence stops */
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

/** A prospect's automatic sequence, seen from their record */
export interface AutoSequenceView {
  id: number;
  status: SequenceStatus;
  dryRun: boolean;
  /** We will know whether they open the emails not yet sent */
  trackOpens: boolean;
  mailbox: { id: number; address: string } | null;
  approvedAt: string | null;
  startedAt: string | null;
  stoppedAt: string | null;
  stopReason: StopReason | null;
  finishedAt: string | null;
  /** Next scheduled send */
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
  /** Subject sent, or current subject of the chosen email while it has not been sent */
  subject: string;
  scheduledFor: string | null;
  sentAt: string | null;
  dryRun: boolean;
  error: string | null;
  createdAt: string;
}

/** “To send” page */
export interface OutboxResponse {
  settings: SendingSettings;
  /** MAILBOX_ENCRYPTION_KEY present and valid: mailboxes can be added */
  encryptionReady: boolean;
  mailboxes: MailboxView[];
  pending: OutgoingEmailView[];
  scheduled: OutgoingEmailView[];
  /** Latest sends, failures and cancellations (50 at most) */
  recent: OutgoingEmailView[];
}

export interface OutboxReport {
  done: number[];
  skipped: { id: number; reason: string }[];
}

/** Result of “Test mailbox” */
export interface MailboxTestResult {
  smtp: { ok: boolean; message: string };
  imap: { ok: boolean; message: string };
}

/** Result of a mailbox check */
export interface PollReport {
  mailboxes: number;
  messages: number;
  replies: number;
  unsubscribes: number;
  bounces: number;
  errors: string[];
}

/** Displayed name of a stage: the first email is only “after the call” if we spoke */
export function emailStepLabel(
  kind: TextKind,
  lead: { journey: Journey; calls: readonly { outcome: CallOutcome }[] },
): string {
  if (kind !== 'email_after_call') return TEXT_KIND_LABELS[kind];
  const context = emailContextOf(lead);
  if (context === 'contact_form') return tr('Message du formulaire');
  return spokeByPhone(context) ? tr('E-mail après l’appel') : TEXT_KIND_LABELS.email_after_call;
}
