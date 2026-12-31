/**
 * Envoi des e-mails programmés, toutes les minutes, un passage à la fois. Tout l'état est en base : après un
 * redémarrage, les e-mails échus partent au passage suivant. Avant chaque envoi : séquence toujours en cours, prospect
 * ni clos ni dans « Ne plus contacter », pause générale, fenêtre d'envoi, plafond du jour et écart minimal de la boîte.
 * Tout est vérifié une seconde fois après la préparation du message, qui peut durer.
 * Un e-mail à la fois par boîte et par passage : jamais de rafale, même après une pause.
 */
import { randomUUID } from 'node:crypto';

import { SENDING_TIME_ZONE, type SendingSettings } from '../../../shared/outbox.js';
import { config } from '../../config.js';
import { db, nowIso, transaction } from '../../db/index.js';
import { addEvent, getLeadRow, getTexts, recordEmailSent, type LeadRow } from '../../db/leads.js';
import { TEXT_KIND_LABELS } from '../../../shared/types.js';
import { beginActivity } from '../../lib/activity.js';
import { emailImage } from '../../modules/registry.js';
import { EmailNotReadyError, emailToWrite, resolvedEmail } from '../senders/compose.js';
import type { SendResult } from '../senders/types.js';
import { encryptionKeyReady } from './crypto.js';
import { deliver } from './deliver.js';
import { deliveryUnknown } from './delivery.js';
import { connectionError, mailboxAccount } from './mailboxes.js';
import { composeEmail, domainOf } from './message.js';
import { dayKey, insideWindow, parseTime } from './schedule.js';
import {
  finishWaitingSequences,
  planForMailbox,
  scheduleNextStep,
  sendingBlocker,
  stopSequence,
} from './sequences.js';
import { sendingSettings } from './settings.js';
import {
  getMailboxRow,
  getOutgoingRow,
  getSequenceRow,
  lastSentAt,
  mailboxCapOn,
  sentCountOnDay,
  sequenceEmails,
  updateOutgoing,
  updateSequence,
  type MailboxRow,
  type OutgoingRow,
  type SequenceRow,
} from './store.js';

import { markTrackedSent, pixelUrl, threadIds, trackEmail } from './tracking.js';

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 15 * 60_000;

const log = (message: string) => console.log(`[decroche] envoi : ${message}`);

/** E-mails échus dont la boîte est active, les plus anciens d'abord */
function dueEmails(now: Date): OutgoingRow[] {
  return db()
    .prepare(
      `SELECT outgoing_emails.* FROM outgoing_emails
       JOIN mailboxes ON mailboxes.id = outgoing_emails.mailbox_id AND mailboxes.active = 1
       WHERE outgoing_emails.status = 'scheduled' AND outgoing_emails.scheduled_for <= ?
       ORDER BY outgoing_emails.scheduled_for LIMIT 50`,
    )
    .all(now.toISOString()) as unknown as OutgoingRow[];
}

function reschedule(email: OutgoingRow, mailbox: MailboxRow, settings: SendingSettings, now: Date) {
  const at = planForMailbox(mailbox, settings, now);
  if (at) updateOutgoing(email.id, { scheduled_for: at.toISOString() });
}

function fail(email: OutgoingRow, message: string): void {
  transaction(() => {
    updateOutgoing(email.id, { status: 'failed', error: message });
    updateSequence(
      email.sequence_id,
      { status: 'stopped', stopped_at: nowIso(), stop_reason: 'failed' },
      'active',
    );
    addEvent(email.lead_id, 'email_failed', `${TEXT_KIND_LABELS[email.step]} · ${message}`);
  });
}

interface Ready {
  email: OutgoingRow;
  sequence: SequenceRow;
  lead: LeadRow;
  mailbox: MailboxRow;
}

/**
 * Cet e-mail peut-il partir maintenant ? Tout est relu en base : appelé avant et après la préparation du message, qui
 * peut attendre un service extérieur. Sinon null, après avoir annulé ou reporté ce qui devait l'être.
 */
function readyToSend(id: number, now: Date): Ready | null {
  const settings = sendingSettings();
  const email = getOutgoingRow(id);
  if (settings.paused || !email || email.status !== 'scheduled') return null;
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence || sequence.status !== 'active') {
    updateOutgoing(email.id, { status: 'canceled', error: 'Envois arrêtés' });
    return null;
  }
  let lead: LeadRow;
  try {
    lead = getLeadRow(email.lead_id);
  } catch {
    return null;
  }
  const blocker = sendingBlocker(lead);
  if (blocker) {
    stopSequence(sequence, blocker.reason, blocker.message);
    return null;
  }
  if (lead.reply_at && (!sequence.approved_at || lead.reply_at >= sequence.approved_at)) {
    stopSequence(sequence, 'replied');
    return null;
  }
  const mailbox = email.mailbox_id !== null ? getMailboxRow(email.mailbox_id) : null;
  if (!mailbox) {
    stopSequence(sequence, 'mailbox_removed');
    return null;
  }
  if (mailbox.active !== 1) return null;
  const windowStart = parseTime(settings.windowStart)!;
  const windowEnd = parseTime(settings.windowEnd)!;
  const today = dayKey(now, SENDING_TIME_ZONE);
  if (
    !insideWindow(now, SENDING_TIME_ZONE, windowStart, windowEnd) ||
    sentCountOnDay(mailbox.id, today) >= mailboxCapOn(mailbox, settings, today)
  ) {
    reschedule(email, mailbox, settings, now);
    return null;
  }
  const last = lastSentAt(mailbox.id);
  if (last && now.getTime() - last.getTime() < settings.minGapMinutes * 60_000) return null;
  return { email, sequence, lead, mailbox };
}

/** Note un e-mail parti (ou simulé) et programme la suite, d'un bloc */
function recordSent(
  { email, lead, mailbox }: Ready,
  { subject, to }: { subject: string; to: string },
  result: Exclude<SendResult, { mode: 'manual' }>,
  trackedId: number | null,
): void {
  transaction(() => {
    updateOutgoing(email.id, { status: 'sent', sent_at: result.sentAt, error: null });
    const sequence = getSequenceRow(email.sequence_id);
    // Prospect supprimé pendant l'envoi
    if (!sequence) return;
    if (!sequence.started_at) updateSequence(sequence.id, { started_at: result.sentAt });
    if (result.mode === 'sent') {
      const eventId = recordEmailSent(
        lead.id,
        email.step,
        subject,
        `depuis ${mailbox.address}`,
        to,
      );
      if (trackedId !== null) markTrackedSent(trackedId, result.sentAt, eventId);
    } else
      addEvent(
        lead.id,
        'email_dry_run',
        `${TEXT_KIND_LABELS[email.step]} · ${subject} · depuis ${mailbox.address}`,
      );
    scheduleNextStep(sequence, { ...email, sent_at: result.sentAt });
  });
}

/** L'e-mail est parti mais son suivi n'a pas pu être écrit : il reste « envoyé », la suite s'arrête, rien ne repart */
function recordSentOnly({ email }: Ready, sentAt: string): void {
  transaction(() => {
    updateOutgoing(email.id, { status: 'sent', sent_at: sentAt, error: null });
    updateSequence(
      email.sequence_id,
      { status: 'stopped', stopped_at: nowIso(), stop_reason: 'failed' },
      'active',
    );
    addEvent(
      email.lead_id,
      'email_failed',
      'L’e-mail est parti, mais je n’ai pas pu préparer la suite : les envois sont arrêtés.',
    );
  });
}

/** Panne passagère : nouvel essai plus tard, sauf si les envois ont été arrêtés pendant la tentative */
function retryLater(email: OutgoingRow, message: string, now: Date): void {
  if (getSequenceRow(email.sequence_id)?.status === 'active')
    updateOutgoing(email.id, {
      status: 'scheduled',
      scheduled_for: new Date(now.getTime() + RETRY_DELAY_MS).toISOString(),
      error: message,
    });
  else updateOutgoing(email.id, { status: 'canceled', error: 'Envois arrêtés' });
}

/** Traite un e-mail échu ; true s'il a été envoyé (ou simulé) */
async function processDue(id: number, now: Date): Promise<boolean> {
  const due = readyToSend(id, now);
  if (!due) return false;

  let resolved;
  try {
    resolved = await resolvedEmail(due.lead.id, due.email.step);
  } catch (error) {
    if (error instanceof EmailNotReadyError) {
      // Arrêté pendant l'attente : ce n'est plus un échec d'envoi
      if (readyToSend(id, now)) fail(due.email, error.message);
      return false;
    }
    throw error;
  }
  // Pendant l'attente : arrêt, réponse, « Ne plus contacter », pause, adresse corrigée…
  const ready = readyToSend(id, now);
  if (!ready || emailToWrite(ready.lead) !== resolved.to) return false;
  const { email, sequence, lead, mailbox } = ready;

  let account;
  try {
    account = mailboxAccount(mailbox);
  } catch (error) {
    fail(email, error instanceof Error ? error.message : String(error));
    return false;
  }
  const previous = sequenceEmails(sequence.id).filter(
    (item) => item.status === 'sent' && item.id !== email.id,
  );
  const first = previous.find((item) => item.step === 'email_after_call');
  // Le premier est parti avant cette suite : la relance rejoint quand même son fil
  const earlier = first ? [] : threadIds(lead.id);
  const firstSubject = first
    ? first.subject
    : earlier.length
      ? (getTexts(lead.id).find((text) => text.kind === 'email_after_call')?.subject ?? null)
      : null;
  // Nouvel essai : même Message-ID, la messagerie du client reconnaît un doublon
  const messageId = email.message_id ?? `<${randomUUID()}@${domainOf(mailbox.address)}>`;
  const composed = composeEmail({
    step: email.step,
    subject: resolved.subject,
    body: resolved.body,
    firstSubject,
    language: resolved.language,
    image: emailImage(lead.id),
    from: { address: mailbox.address, displayName: mailbox.display_name },
    signature: mailbox.signature_html,
    to: resolved.to,
    messageId,
    previousMessageIds: first
      ? previous.map((item) => item.message_id).filter((id): id is string => !!id)
      : earlier,
  });
  const claimed = updateOutgoing(
    email.id,
    {
      status: 'sending',
      attempts: email.attempts + 1,
      subject: composed.subject,
      body: composed.text,
      to_address: resolved.to,
      message_id: messageId,
    },
    'scheduled',
  );
  if (!claimed) return false;

  const dryRun = sequence.dry_run === 1;
  const tracked = dryRun
    ? null
    : trackEmail({
        leadId: lead.id,
        mailboxId: mailbox.id,
        outgoingId: email.id,
        to: resolved.to,
        messageId,
        track: sequence.track_opens === 1,
      });
  let result: SendResult;
  try {
    result = await deliver(
      account,
      {
        leadId: lead.id,
        to: composed.to,
        subject: composed.subject,
        body: composed.text,
        html: composed.html,
        messageId,
        inReplyTo: composed.inReplyTo,
        references: composed.references,
        headers: composed.headers,
      },
      { pixel: tracked && pixelUrl(tracked), dryRun },
    );
  } catch (error) {
    const message = connectionError(error, account);
    if (deliveryUnknown(error))
      fail(
        email,
        'Connexion coupée pendant l’envoi : vérifie dans « Messages envoyés » de la boîte s’il est parti, sinon « Réessayer ».',
      );
    else if (email.attempts + 1 >= MAX_ATTEMPTS || /identifiants refusés|^5\d\d/i.test(message))
      fail(email, message);
    else retryLater(email, message, now);
    log(`échec · prospect ${lead.id} · ${email.step} · ${message}`);
    return false;
  }
  if (result.mode === 'manual') {
    fail(email, 'Envoi manuel inattendu');
    return false;
  }
  // Hors du try de l'envoi : une erreur d'écriture ne doit jamais faire repartir un e-mail déjà remis
  try {
    recordSent(ready, { subject: composed.subject, to: resolved.to }, result, tracked?.id ?? null);
  } catch (error) {
    log(
      `parti mais mal noté · e-mail ${email.id} · ${error instanceof Error ? error.message : String(error)}`,
    );
    recordSentOnly(ready, result.sentAt);
  }
  log(`${dryRun ? 'essai' : 'envoyé'} · prospect ${lead.id} · ${email.step} · ${mailbox.address}`);
  return true;
}

let running = false;

/** Un passage : séquences terminées, puis les e-mails échus (un par boîte) */
export async function sendDueEmails(now = new Date()): Promise<void> {
  if (running) return;
  running = true;
  const endActivity = beginActivity('envoi d’e-mails');
  try {
    finishWaitingSequences(now);
    if (sendingSettings().paused || !encryptionKeyReady(config.mailboxEncryptionKey)) return;
    const used = new Set<number>();
    for (const email of dueEmails(now)) {
      if (email.mailbox_id === null || used.has(email.mailbox_id)) continue;
      used.add(email.mailbox_id);
      try {
        await processDue(email.id, now);
      } catch (error) {
        log(
          `erreur inattendue · e-mail ${email.id} · ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  } finally {
    endActivity();
    running = false;
  }
}

/**
 * Au démarrage : un e-mail resté « en cours d'envoi » a peut-être été envoyé avant l'arrêt. Il n'est jamais renvoyé
 * seul : il passe en échec, à vérifier dans la boîte d'envoi puis « Réessayer » si besoin.
 */
export function markInterruptedSends(): void {
  const rows = db()
    .prepare("SELECT * FROM outgoing_emails WHERE status = 'sending'")
    .all() as unknown as OutgoingRow[];
  for (const email of rows)
    fail(
      email,
      'Envoi interrompu par un redémarrage : vérifie dans « Messages envoyés » de la boîte s’il est parti, sinon « Réessayer ».',
    );
}
