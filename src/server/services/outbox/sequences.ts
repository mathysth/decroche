/**
 * Sequences sent by the tool: adding to the “To send” queue, approval (mailbox picked by rotation, first slot),
 * stopping, new attempt, and effects of received messages (reply, “stop”, bounce).
 */
import { and, eq, isNotNull, lte } from 'drizzle-orm';

import { currentUser, currentUserId } from '../accounts/context.js';
import { followUpOffsets } from '../../../shared/follow-up.js';
import {
  SENDING_TIME_ZONE,
  STOP_REASON_LABELS,
  type OutboxReport,
  type SendingSettings,
  type StopReason,
} from '../../../shared/outbox.js';
import {
  EMAIL_KINDS,
  TEXT_KIND_LABELS,
  type EmailKind,
  type LeadStatus,
} from '../../../shared/types.js';
import { errorText } from '../../db/functions.js';
import { addDnc, blockingReasons, DoNotContactError } from '../../db/dnc.js';
import { db, nowIso, transaction } from '../../db/index.js';
import { emailSequences } from '../../db/schema/index.js';
import { roleOf, statusFor, statusLabel } from '../../db/statuses.js';
import {
  addEvent,
  doNotContactLead,
  getCalls,
  getLeadRow,
  isLiveLead,
  getTexts,
  leadFollowUp,
  leadIdentifiers,
  NotFoundError,
  updateLead,
  type LeadRow,
} from '../../db/leads.js';
import { ConflictError } from '../../lib/errors.js';
import { emitModuleEvent } from '../../modules/queue.js';
import { isWonByModule } from '../../modules/registry.js';
import { EmailNotReadyError, emailToWrite, resolvedEmail } from '../senders/compose.js';
import { currentSettings } from '../settings/index.js';
import { addDays, dayKey, parseTime, pickMailbox, planSendTime, zonedTime } from './schedule.js';
import { sendingSettings } from './settings.js';
import {
  cancelPendingEmails,
  getMailboxRow,
  getOutgoingRow,
  getSequenceRow,
  insertOutgoing,
  insertSequence,
  listMailboxRows,
  mailboxCapOn,
  mailboxesFor,
  mailboxLoad,
  mailboxTimesOnDay,
  openSequence,
  preferredMailboxId,
  sequenceEmails,
  updateOutgoing,
  updateSequence,
  type AnsweredEmail,
  type MailboxRow,
  type OutgoingRow,
  type SequenceRow,
} from './store.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Status behaviors where we no longer write to the lead (via roleOf) */
export const CLOSED_FOR_SENDING: LeadStatus[] = ['converted', 'not_interested', 'do_not_contact'];

/** Expected refusals for a lead (listed in the report); any other error propagates */
function isExpected(error: unknown): boolean {
  return (
    error instanceof ConflictError ||
    error instanceof EmailNotReadyError ||
    error instanceof DoNotContactError ||
    error instanceof NotFoundError
  );
}

/** Why the sequence cannot go out (or can no longer go out) for this lead; null if all is well */
export function sendingBlocker(row: LeadRow): { reason: StopReason; message: string } | null {
  const role = roleOf(row.status);
  if ((CLOSED_FOR_SENDING as readonly string[]).includes(role))
    return {
      reason: role === 'do_not_contact' ? 'do_not_contact' : 'lead_closed',
      message: `They are at the step “${statusLabel(row.status)}”.`,
    };
  if (isWonByModule(row.id)) return { reason: 'lead_closed', message: 'They’re already a client.' };
  const blocked = blockingReasons(leadIdentifiers(row));
  if (blocked.length > 0)
    return {
      reason: 'do_not_contact',
      message: `On the “Do not contact” list: ${blocked.join(', ')}.`,
    };
  return null;
}

/** A mailbox slot from `earliest`, with the current settings */
export function planForMailbox(
  mailbox: MailboxRow,
  settings: SendingSettings,
  earliest: Date,
  random: () => number = Math.random,
): Date | null {
  return planSendTime({
    earliest,
    timeZone: SENDING_TIME_ZONE,
    windowStart: parseTime(settings.windowStart)!,
    windowEnd: parseTime(settings.windowEnd)!,
    minGapMs: settings.minGapMinutes * 60_000,
    capFor: (day) => mailboxCapOn(mailbox, settings, day),
    taken: (day) => mailboxTimesOnDay(mailbox.id, day),
    random,
  });
}

// ---- Adding to the queue -----------------------------------------------------------------------------------------

/** Everything that prevents queueing and can be read from the database, without waiting; throws the reason */
function assertQueueable(leadId: number): LeadRow {
  const row = getLeadRow(leadId);
  const blocker = sendingBlocker(row);
  if (blocker) throw new ConflictError(blocker.message);
  if (openSequence(leadId))
    throw new ConflictError('Their emails are already queued or going out.');
  const texts = getTexts(leadId);
  if (texts.find((text) => text.kind === 'email_after_call')?.sentAt)
    throw new ConflictError(
      'The first email was already sent by hand. Send the next ones yourself, from their conversation.',
    );
  const missing = EMAIL_KINDS.filter((kind) => !texts.some((text) => text.kind === kind));
  if (missing.length > 0)
    throw new EmailNotReadyError(
      `First choose a version of: ${missing.map((kind) => TEXT_KIND_LABELS[kind]).join(', ')}.`,
    );
  if (
    row.journey === 'form_first' &&
    !texts.find((text) => text.kind === 'email_after_call')?.sentAt
  )
    throw new ConflictError(
      'The first message gets pasted into the form on their website. Send the next ones by hand, from their conversation.',
    );
  if (row.journey === 'call_first') {
    const positiveCall = getCalls(leadId).some((call) => call.outcome === 'interested');
    if (!positiveCall && roleOf(row.status) !== 'interested')
      throw new ConflictError(
        'Emails go out after a good call. Call them, or say where you stand in the message menu: “Asked me for an email” or “Never spoken on the phone”.',
      );
  }
  return row;
}

async function enqueueOne(leadId: number, settings: SendingSettings): Promise<void> {
  assertQueueable(leadId);
  // Anything that would prevent sending (resume link, address…) is reported right away
  for (const kind of EMAIL_KINDS) await resolvedEmail(leadId, kind);
  transaction(() => {
    // During the wait: queued by someone else, closed, “Do not contact”…
    const to = emailToWrite(assertQueueable(leadId));
    if (!to)
      throw new EmailNotReadyError('I don’t have their email address: add it to their profile.');
    const sequenceId = insertSequence(leadId, settings.dryRun);
    insertOutgoing({
      sequenceId,
      leadId,
      step: 'email_after_call',
      mailboxId: null,
      status: 'pending_approval',
      to,
      scheduledFor: null,
      dryRun: settings.dryRun,
    });
    addEvent(leadId, 'sequence_queued', `Four emails to ${to}, waiting for approval`);
  });
}

export async function enqueueLeads(leadIds: readonly number[]): Promise<OutboxReport> {
  const settings = sendingSettings();
  const report: OutboxReport = { done: [], skipped: [] };
  for (const id of leadIds) {
    try {
      await enqueueOne(id, settings);
      report.done.push(id);
    } catch (error) {
      if (!isExpected(error)) throw error;
      report.skipped.push({ id, reason: errorText(error) });
    }
  }
  return report;
}

// ---- Approval ------------------------------------------------------------------------------------------------

function activeMailboxes(): MailboxRow[] {
  return listMailboxRows().filter((mailbox) => mailbox.active === 1);
}

/** The e-mail is still awaiting approval and its lead can still receive it; otherwise throws the reason */
function awaitingApproval(outgoingId: number): { email: OutgoingRow; sequence: SequenceRow } {
  const email = getOutgoingRow(outgoingId);
  if (!email || email.status !== 'pending_approval')
    throw new ConflictError('This email is no longer waiting for approval.');
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence || sequence.status !== 'pending_approval')
    throw new ConflictError('These emails no longer need your OK.');
  const blocker = sendingBlocker(getLeadRow(email.lead_id));
  if (blocker) throw new ConflictError(blocker.message);
  return { email, sequence };
}

const approvalText = (settings: SendingSettings, mailbox: MailboxRow, at: Date): string =>
  `${settings.dryRun ? 'Dry run · ' : ''}From ${mailbox.address}, first email scheduled for ${at.toLocaleString('en-GB', { timeZone: SENDING_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short' })}`;

async function approveOne(outgoingId: number, settings: SendingSettings): Promise<void> {
  const resolved = await resolvedEmail(
    awaitingApproval(outgoingId).email.lead_id,
    'email_after_call',
  );
  // During the wait, sending may have been stopped or approved elsewhere
  const { email, sequence } = awaitingApproval(outgoingId);
  const mailboxes = activeMailboxes();
  if (mailboxes.length === 0)
    throw new ConflictError('No sending mailbox is on: add one in Settings, “Sending mailboxes”.');
  // The default address of the person approving; without a choice, they share the work
  const preferred = preferredMailboxId(currentUserId());
  const mailbox =
    mailboxes.find(({ id }) => id === preferred) ??
    pickMailbox(mailboxes.map((row) => ({ ...row, load: mailboxLoad(row.id) })));
  const at = mailbox ? planForMailbox(mailbox, settings, new Date()) : null;
  if (!mailbox || !at)
    throw new ConflictError(
      'No sending slot in the next 30 days: check the sending window and the caps.',
    );
  const now = nowIso();
  transaction(() => {
    const approved = updateSequence(
      sequence.id,
      {
        status: 'active',
        mailbox_id: mailbox.id,
        approved_at: now,
        approved_by_user_id: currentUserId(),
        dry_run: settings.dryRun ? 1 : 0,
      },
      'pending_approval',
    );
    if (!approved) throw new ConflictError('These emails no longer need your OK.');
    const scheduled = updateOutgoing(
      email.id,
      {
        status: 'scheduled',
        mailbox_id: mailbox.id,
        scheduled_for: at.toISOString(),
        to_address: resolved.to,
        dry_run: settings.dryRun ? 1 : 0,
        error: null,
      },
      'pending_approval',
    );
    if (!scheduled) throw new ConflictError('This email is no longer waiting for approval.');
  });
  addEvent(email.lead_id, 'sequence_approved', approvalText(settings, mailbox, at));
}

export async function approveEmails(ids: readonly number[]): Promise<OutboxReport> {
  const settings = sendingSettings();
  const report: OutboxReport = { done: [], skipped: [] };
  for (const id of ids) {
    try {
      await approveOne(id, settings);
      report.done.push(id);
    } catch (error) {
      if (!isExpected(error)) throw error;
      report.skipped.push({ id, reason: errorText(error) });
    }
  }
  return report;
}

// ---- Follow-ups for a client we have already written to
// ---------------------------------------------------------------

/**
 * The first e-mail has gone out (by hand, or before a stop): Décroche takes over. Nothing starts without this choice,
 * made client by client.
 */
export async function startFollowUps(leadId: number): Promise<void> {
  const settings = sendingSettings();
  const check = () => {
    const row = getLeadRow(leadId);
    const blocker = sendingBlocker(row);
    if (blocker) throw new ConflictError(blocker.message);
    if (openSequence(leadId))
      throw new ConflictError('Their emails are already queued or going out.');
    if (row.reply_at) throw new ConflictError('They replied: answer them before following up.');
    const { stage, next, steps } = leadFollowUp(row);
    if (stage !== 'active' || !next)
      throw new ConflictError('There is no follow-up to send to this client.');
    const index = EMAIL_KINDS.indexOf(next.kind);
    const last = steps[index - 1]!;
    return { row, last: { step: last.kind, sentAt: last.sentAt! }, left: EMAIL_KINDS.slice(index) };
  };
  // A missing text or an expired link is reported now, not on the day of the follow-up
  for (const kind of check().left) await resolvedEmail(leadId, kind);
  const { row, last } = check();
  const to = emailToWrite(row);
  if (!to)
    throw new EmailNotReadyError('I don’t have their email address: add it to their profile.');
  // Their default address, otherwise the mailbox of the last e-mail
  const mailbox = mailboxesFor(leadId, currentUser())[0];
  if (!mailbox)
    throw new ConflictError('No sending mailbox is on: add one in Settings, “Sending mailboxes”.');
  transaction(() => {
    const id = insertSequence(leadId, settings.dryRun);
    const now = nowIso();
    updateSequence(id, {
      status: 'active',
      mailbox_id: mailbox.id,
      approved_at: now,
      approved_by_user_id: currentUserId(),
    });
    const at = scheduleNextStep(getSequenceRow(id)!, {
      step: last.step,
      sent_at: last.sentAt,
      mailbox_id: mailbox.id,
      to_address: to,
    });
    if (!at)
      throw new ConflictError(
        'No sending slot in the next 30 days: check the sending window and the caps.',
      );
    addEvent(leadId, 'sequence_approved', approvalText(settings, mailbox, at));
  });
}

// ---- Stop, cancel, new attempt ---------------------------------------------------------------------------

/** Stops a sequence (pending or ongoing): e-mails not yet sent are cancelled */
export function stopSequence({ id }: SequenceRow, reason: StopReason, detail?: string): void {
  // Read again: the row received may date from before a wait
  const sequence = getSequenceRow(id);
  if (!sequence || (sequence.status !== 'pending_approval' && sequence.status !== 'active')) return;
  const label = STOP_REASON_LABELS[reason];
  transaction(() => {
    cancelPendingEmails(sequence.id, label);
    updateSequence(sequence.id, {
      status: sequence.status === 'pending_approval' ? 'canceled' : 'stopped',
      stopped_at: nowIso(),
      stop_reason: reason,
    });
  });
  addEvent(sequence.lead_id, 'sequence_stopped', detail ? `${label} · ${detail}` : label);
}

export function stopSequenceById(id: number, reason: StopReason = 'manual'): SequenceRow {
  const sequence = getSequenceRow(id);
  if (!sequence) throw new NotFoundError('Emails not found');
  stopSequence(sequence, reason);
  return getSequenceRow(id)!;
}

/** Stops a lead's open sequence, if it has one (closed status, “do not contact”…) */
export function stopOpenSequence(leadId: number, reason: StopReason, detail?: string): void {
  const sequence = openSequence(leadId);
  if (sequence) stopSequence(sequence, reason, detail);
}

/** Cancels an e-mail awaiting approval (and its sequence) */
export function cancelEmail(id: number): void {
  const email = getOutgoingRow(id);
  if (!email) throw new NotFoundError('Email not found');
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence) throw new NotFoundError('Emails not found');
  if (email.status !== 'pending_approval' && email.status !== 'scheduled')
    throw new ConflictError('This email has already gone out or been stopped.');
  stopSequence(sequence, 'manual');
}

/** New attempt for a failed e-mail: the sequence resumes, the e-mail is rescheduled at the next slot */
export function retryEmail(id: number): void {
  const email = getOutgoingRow(id);
  if (!email || email.status !== 'failed') throw new ConflictError('This email hasn’t failed.');
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence) throw new NotFoundError('Emails not found');
  if (sequence.status !== 'stopped' || sequence.stop_reason !== 'failed')
    throw new ConflictError('The emails stopped for another reason: they don’t start again.');
  // Queued again since: resuming the old series would write to them twice
  if (openSequence(email.lead_id))
    throw new ConflictError('Their emails are already queued or going out.');
  const blocker = sendingBlocker(getLeadRow(email.lead_id));
  if (blocker) throw new ConflictError(blocker.message);
  const mailbox = email.mailbox_id !== null ? getMailboxRow(email.mailbox_id) : null;
  if (!mailbox) throw new ConflictError('The mailbox that sent these emails was deleted.');
  const at = planForMailbox(mailbox, sendingSettings(), new Date());
  if (!at) throw new ConflictError('No sending slot in the next 30 days.');
  transaction(() => {
    updateSequence(sequence.id, { status: 'active', stopped_at: null, stop_reason: null });
    updateOutgoing(email.id, { status: 'scheduled', scheduled_for: at.toISOString(), error: null });
  });
}

// ---- After a sending --------------------------------------------------------------------------------------------

/** Schedules the next step after a sending, or the wait for a reply after the last message. Returns its date. */
export function scheduleNextStep(
  sequence: SequenceRow,
  sent: Pick<OutgoingRow, 'step' | 'sent_at' | 'mailbox_id' | 'to_address'>,
): Date | null {
  // Stopped while the e-mail was going out: nothing follows
  if (sequence.status !== 'active') return null;
  const index = EMAIL_KINDS.indexOf(sent.step);
  const settings = sendingSettings();
  const next: EmailKind | undefined = EMAIL_KINDS[index + 1];
  if (!next) {
    updateSequence(sequence.id, {
      finish_after: new Date(Date.now() + settings.replyWaitDays * DAY_MS).toISOString(),
    });
    return null;
  }
  const first = sequenceEmails(sequence.id).find((email) => email.step === 'email_after_call');
  const offsets = followUpOffsets(currentSettings());
  // Day of the follow-up, counted from the first e-mail; if it went out before this sequence, from the last one: turned
  // on late, overdue follow-ups don't all go out the same day
  const from = new Date(first?.sent_at ?? sent.sent_at ?? Date.now());
  const day = addDays(
    dayKey(from, SENDING_TIME_ZONE),
    first ? offsets[next] : offsets[next] - offsets[sent.step],
  );
  const earliest = new Date(Math.max(zonedTime(day, 0, SENDING_TIME_ZONE).getTime(), Date.now()));
  const mailbox = sent.mailbox_id !== null ? getMailboxRow(sent.mailbox_id) : null;
  if (!mailbox) {
    stopSequence(sequence, 'mailbox_removed');
    return null;
  }
  const at = planForMailbox(mailbox, settings, earliest);
  insertOutgoing({
    sequenceId: sequence.id,
    leadId: sequence.lead_id,
    step: next,
    mailboxId: mailbox.id,
    status: at ? 'scheduled' : 'failed',
    to: sent.to_address,
    scheduledFor: at?.toISOString() ?? null,
    dryRun: sequence.dry_run === 1,
  });
  if (!at) {
    updateSequence(sequence.id, { status: 'stopped', stopped_at: nowIso(), stop_reason: 'failed' });
    addEvent(sequence.lead_id, 'email_failed', 'No sending slot for the next follow-up');
  }
  return at;
}

/**
 * Sequences whose reply deadline has passed: finished. “E-mail first” journey with no reply: the lead moves to calls
 * (except in test mode, which never changes the status).
 */
export function finishWaitingSequences(now = new Date()): void {
  const rows = db()
    .select()
    .from(emailSequences)
    .where(
      and(
        eq(emailSequences.status, 'active'),
        isNotNull(emailSequences.finish_after),
        lte(emailSequences.finish_after, now.toISOString()),
      ),
    )
    .all();
  for (const sequence of rows) transaction(() => finishSequence(sequence, now));
}

function finishSequence(sequence: SequenceRow, now: Date): void {
  updateSequence(sequence.id, { status: 'finished', finished_at: now.toISOString() });
  let lead: LeadRow;
  try {
    lead = getLeadRow(sequence.lead_id);
  } catch {
    return;
  }
  const toCall =
    sequence.dry_run === 0 &&
    lead.journey === 'email_first' &&
    !lead.reply_at &&
    !(CLOSED_FOR_SENDING as readonly string[]).includes(roleOf(lead.status)) &&
    !isWonByModule(lead.id);
  addEvent(
    lead.id,
    'sequence_finished',
    toCall ? 'No reply: to call' : 'All four emails have gone out, no reply',
  );
  if (toCall)
    updateLead(lead.id, { status: statusFor('to_call'), next_action_at: now.toISOString() });
}

// ---- Received messages --------------------------------------------------------------------------------------------

/** Reply from the lead: sequence stopped, reply to handle in “To call today” */
export function onReply(email: AnsweredEmail, excerpt: string): void {
  const sequence = email.sequence_id !== null ? getSequenceRow(email.sequence_id) : null;
  if (sequence) stopSequence(sequence, 'replied');
  addEvent(email.lead_id, 'email_reply', excerpt || null);
  emitModuleEvent('email.replied', email.lead_id, {});
  updateLead(email.lead_id, {
    reply_at: nowIso(),
    reply_excerpt: excerpt || null,
    next_action_at: nowIso(),
  });
}

/** “stop” or unsubscribe: “Do not contact” and sequence stopped */
export function onUnsubscribe(email: AnsweredEmail, excerpt: string): void {
  const sequence = email.sequence_id !== null ? getSequenceRow(email.sequence_id) : null;
  if (sequence) stopSequence(sequence, 'unsubscribed');
  addEvent(email.lead_id, 'email_unsubscribe', excerpt || null);
  doNotContactLead(email.lead_id, 'Replied “stop” to an email');
}

/** Bounce: the address goes to “Do not contact” (invalid address), the sequence stops */
export function onBounce(email: AnsweredEmail, address: string): void {
  addDnc('email', address.toLowerCase(), 'Invalid address (email returned)');
  const sequence = email.sequence_id !== null ? getSequenceRow(email.sequence_id) : null;
  if (sequence) stopSequence(sequence, 'bounced', address);
  addEvent(email.lead_id, 'email_bounced', address);
  if (!isLiveLead(email.lead_id)) return;
  const lead = getLeadRow(email.lead_id);
  // The e-mail does not get through: e-mail journeys switch to calling
  if (
    email.dry_run === 0 &&
    (lead.journey === 'email_first' || lead.journey === 'email_requested') &&
    !(CLOSED_FOR_SENDING as readonly string[]).includes(roleOf(lead.status)) &&
    !isWonByModule(lead.id)
  )
    updateLead(lead.id, { status: statusFor('to_call'), next_action_at: nowIso() });
}

export function onAutoReply(email: AnsweredEmail, excerpt: string): void {
  addEvent(email.lead_id, 'email_auto_reply', excerpt || null);
}

/** Reply handled: it leaves “To call today” */
export function markReplyHandled(leadId: number): void {
  const lead = getLeadRow(leadId);
  if (!lead.reply_at) return;
  updateLead(leadId, { reply_at: null });
  addEvent(leadId, 'reply_handled');
}
