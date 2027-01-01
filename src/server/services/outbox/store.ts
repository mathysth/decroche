/**
 * Database access for automatic sending: mailboxes, sequences, queued emails and received messages. A mailbox's
 * encrypted password never leaves here for the interface.
 */
import {
  and,
  count,
  desc,
  eq,
  getColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  ne,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { unionAll, type SQLiteColumn } from 'drizzle-orm/sqlite-core';

import type {
  AutoSequenceView,
  MailboxProvider,
  MailboxView,
  OutgoingEmailView,
  OutgoingStatus,
  SendingSettings,
  SequenceStatus,
} from '../../../shared/outbox.js';
import { SENDING_TIME_ZONE } from '../../../shared/outbox.js';
import type { EmailKind } from '../../../shared/types.js';
import { coalesce, errorText } from '../../db/functions.js';
import { db, nowIso } from '../../db/index.js';
import {
  emailSequences,
  inboundEmails,
  liveLeads,
  mailboxes,
  outgoingEmails,
  sentEmails,
  texts,
  users,
} from '../../db/schema/index.js';
import { ConflictError } from '../../lib/errors.js';
import { capForDay, dayKey, zonedTime } from './schedule.js';

export type MailboxRow = typeof mailboxes.$inferSelect;
export type SequenceRow = typeof emailSequences.$inferSelect;
export type OutgoingRow = typeof outgoingEmails.$inferSelect;

/** A sent email that it replies to, whether it went out on a click or on its own */
export interface AnsweredEmail {
  lead_id: number;
  /** null: sent on click */
  sequence_id: number | null;
  dry_run: number;
  to_address: string;
}

const lower = (value: SQLWrapper): SQL<string> => sql<string>`lower(${value})`;

// ---- Mailboxes -------------------------------------------------------------------------------------------------

export function listMailboxRows(): MailboxRow[] {
  return db().select().from(mailboxes).orderBy(mailboxes.id).all();
}

export function getMailboxRow(id: number): MailboxRow | null {
  return db().select().from(mailboxes).where(eq(mailboxes.id, id)).get() ?? null;
}

export function insertMailbox(input: {
  provider: MailboxProvider;
  address: string;
  login: string | null;
  displayName: string;
  passwordEnc: string;
  dailyCap: number;
  owner: number | null;
}): number {
  const now = nowIso();
  return db()
    .insert(mailboxes)
    .values({
      provider: input.provider,
      address: input.address,
      login: input.login,
      display_name: input.displayName,
      password_enc: input.passwordEnc,
      password_updated_at: now,
      daily_cap: input.dailyCap,
      active: 1,
      started_at: now,
      created_at: now,
      updated_at: now,
      owner_user_id: input.owner,
    })
    .returning({ id: mailboxes.id })
    .get().id;
}

type MailboxUpdate = Partial<
  Pick<
    MailboxRow,
    | 'display_name'
    | 'signature_html'
    | 'password_enc'
    | 'password_updated_at'
    | 'daily_cap'
    | 'active'
    | 'imap_uid_validity'
    | 'imap_last_uid'
    | 'last_check_at'
    | 'last_check_ok'
    | 'last_check_message'
    | 'last_poll_at'
    | 'last_poll_ok'
    | 'last_poll_message'
  >
>;

/** A field left undefined is not touched */
export function updateMailbox(id: number, fields: MailboxUpdate): void {
  db()
    .update(mailboxes)
    .set({ ...fields, updated_at: nowIso() })
    .where(eq(mailboxes.id, id))
    .run();
}

export function deleteMailbox(id: number): void {
  db().delete(mailboxes).where(eq(mailboxes.id, id)).run();
}

/** Paris day, as the database writes its dates: from the first instant to the one after the last */
const dayBounds = (day: string) => ({
  start: zonedTime(day, 0, SENDING_TIME_ZONE).toISOString(),
  end: zonedTime(day, 24 * 60, SENDING_TIME_ZONE).toISOString(),
});
const within = (column: SQLWrapper, { start, end }: ReturnType<typeof dayBounds>) =>
  and(gte(column, start), lt(column, end));

/** Click sends from this mailbox: they count in the same day as the automatic sends */
const directFrom = (mailboxId: number) =>
  and(eq(sentEmails.mailbox_id, mailboxId), isNull(sentEmails.outgoing_id));

const sentFrom = (mailboxId: number) =>
  and(eq(outgoingEmails.mailbox_id, mailboxId), eq(outgoingEmails.status, 'sent'));

/** Sending times (done or scheduled) of a mailbox on a Paris day */
export function mailboxTimesOnDay(mailboxId: number, day: string): Date[] {
  const bounds = dayBounds(day);
  const rows = unionAll(
    db()
      .select({
        at: coalesce<string | null>(outgoingEmails.sent_at, outgoingEmails.scheduled_for).as('at'),
      })
      .from(outgoingEmails)
      .where(
        and(
          eq(outgoingEmails.mailbox_id, mailboxId),
          or(
            and(eq(outgoingEmails.status, 'sent'), within(outgoingEmails.sent_at, bounds)),
            and(
              inArray(outgoingEmails.status, ['scheduled', 'sending']),
              within(outgoingEmails.scheduled_for, bounds),
            ),
          ),
        ),
      ),
    db()
      .select({ at: sentEmails.sent_at })
      .from(sentEmails)
      .where(and(directFrom(mailboxId), within(sentEmails.sent_at, bounds))),
  ).all();
  return rows.map((row) => new Date(row.at!));
}

export function sentCountOnDay(mailboxId: number, day: string): number {
  const bounds = dayBounds(day);
  const sent = unionAll(
    db()
      .select({ at: outgoingEmails.sent_at })
      .from(outgoingEmails)
      .where(and(sentFrom(mailboxId), within(outgoingEmails.sent_at, bounds))),
    db()
      .select({ at: sentEmails.sent_at })
      .from(sentEmails)
      .where(and(directFrom(mailboxId), within(sentEmails.sent_at, bounds))),
  ).as('sent');
  return db().select({ n: count() }).from(sent).get()!.n;
}

export function lastSentAt(mailboxId: number): Date | null {
  const sent = unionAll(
    db().select({ at: outgoingEmails.sent_at }).from(outgoingEmails).where(sentFrom(mailboxId)),
    db().select({ at: sentEmails.sent_at }).from(sentEmails).where(directFrom(mailboxId)),
  ).as('sent');
  const row = db()
    .select({ at: max(sent.at) })
    .from(sent)
    .get();
  return row?.at ? new Date(row.at) : null;
}

/** Load of a mailbox: emails scheduled or in progress, and the active sequences it carries */
export function mailboxLoad(mailboxId: number): number {
  return db()
    .select({ n: count() })
    .from(emailSequences)
    .where(and(eq(emailSequences.mailbox_id, mailboxId), eq(emailSequences.status, 'active')))
    .get()!.n;
}

export function mailboxCapOn(row: MailboxRow, settings: SendingSettings, day: string): number {
  return capForDay({
    dailyCap: row.daily_cap,
    rampUp: settings.rampUp,
    startDay: dayKey(new Date(row.started_at), SENDING_TIME_ZONE),
    day,
  });
}

/** The address this person writes from by default, if they chose one */
export function preferredMailboxId(userId: number | null): number | null {
  if (userId === null) return null;
  const row = db()
    .select({ id: users.preferred_mailbox_id })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  return row?.id ?? null;
}

export function preferMailbox(userId: number, mailboxId: number | null): void {
  db().update(users).set({ preferred_mailbox_id: mailboxId }).where(eq(users.id, userId)).run();
}

export function toMailboxView(
  row: MailboxRow,
  settings: SendingSettings,
  preferredId: number | null,
): MailboxView {
  const today = dayKey(new Date(), SENDING_TIME_ZONE);
  const scheduledToday = db()
    .select({ n: count() })
    .from(outgoingEmails)
    .where(
      and(
        eq(outgoingEmails.mailbox_id, row.id),
        inArray(outgoingEmails.status, ['scheduled', 'sending']),
        within(outgoingEmails.scheduled_for, dayBounds(today)),
      ),
    )
    .get()!.n;
  const check = (at: string | null, ok: number | null, message: string | null) =>
    at ? { at, ok: ok === 1, message } : null;
  return {
    id: row.id,
    provider: row.provider,
    login: row.login,
    preferred: row.id === preferredId,
    address: row.address,
    displayName: row.display_name,
    dailyCap: row.daily_cap,
    active: row.active === 1,
    passwordUpdatedAt: row.password_updated_at,
    startedAt: row.started_at,
    capToday: mailboxCapOn(row, settings, today),
    sentToday: sentCountOnDay(row.id, today),
    scheduledToday,
    lastCheck: check(row.last_check_at, row.last_check_ok, row.last_check_message),
    lastPoll: check(row.last_poll_at, row.last_poll_ok, row.last_poll_message),
    createdAt: row.created_at,
  };
}

// ---- Sequences and emails --------------------------------------------------------------------------------------

export function getSequenceRow(id: number): SequenceRow | null {
  return db().select().from(emailSequences).where(eq(emailSequences.id, id)).get() ?? null;
}

/** Latest sequence of a lead */
export function latestSequence(leadId: number): SequenceRow | null {
  return (
    db()
      .select()
      .from(emailSequences)
      .where(eq(emailSequences.lead_id, leadId))
      .orderBy(desc(emailSequences.id))
      .limit(1)
      .get() ?? null
  );
}

/** Sequence awaiting approval or running */
export function openSequence(leadId: number): SequenceRow | null {
  return (
    db()
      .select()
      .from(emailSequences)
      .where(
        and(
          eq(emailSequences.lead_id, leadId),
          inArray(emailSequences.status, ['pending_approval', 'active']),
        ),
      )
      .orderBy(desc(emailSequences.id))
      .limit(1)
      .get() ?? null
  );
}

/** Only one open sequence per lead: a unique index refuses the second one */
function oneOpenSequence<T>(write: () => T): T {
  try {
    return write();
  } catch (error) {
    if (/UNIQUE constraint failed: email_sequences/.test(errorText(error)))
      throw new ConflictError('Their emails are already queued or going out.');
    throw error;
  }
}

export function insertSequence(leadId: number, dryRun: boolean): number {
  const now = nowIso();
  return oneOpenSequence(() =>
    db()
      .insert(emailSequences)
      .values({
        lead_id: leadId,
        status: 'pending_approval',
        dry_run: dryRun ? 1 : 0,
        created_at: now,
        updated_at: now,
      })
      .returning({ id: emailSequences.id })
      .get(),
  ).id;
}

/** `from`: changes nothing if the sequence is no longer in that state. Returns false if nothing changed. */
export function updateSequence(
  id: number,
  fields: Partial<Omit<SequenceRow, 'id' | 'lead_id' | 'created_at' | 'updated_at'>>,
  from?: SequenceStatus,
): boolean {
  const result = oneOpenSequence(() =>
    db()
      .update(emailSequences)
      .set({ ...fields, updated_at: nowIso() })
      .where(and(eq(emailSequences.id, id), from && eq(emailSequences.status, from)))
      .run(),
  );
  return Number(result.changes) > 0;
}

export function insertOutgoing(input: {
  sequenceId: number;
  leadId: number;
  step: EmailKind;
  mailboxId: number | null;
  status: OutgoingStatus;
  to: string;
  scheduledFor: string | null;
  dryRun: boolean;
}): number {
  const now = nowIso();
  return db()
    .insert(outgoingEmails)
    .values({
      sequence_id: input.sequenceId,
      lead_id: input.leadId,
      step: input.step,
      mailbox_id: input.mailboxId,
      status: input.status,
      to_address: input.to,
      scheduled_for: input.scheduledFor,
      dry_run: input.dryRun ? 1 : 0,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: outgoingEmails.id })
    .get().id;
}

export function getOutgoingRow(id: number): OutgoingRow | null {
  return db().select().from(outgoingEmails).where(eq(outgoingEmails.id, id)).get() ?? null;
}

/** `from`: changes nothing if the email is no longer in that state. Returns false if nothing changed. */
export function updateOutgoing(
  id: number,
  fields: Partial<
    Omit<OutgoingRow, 'id' | 'sequence_id' | 'lead_id' | 'created_at' | 'updated_at'>
  >,
  from?: OutgoingStatus,
): boolean {
  const result = db()
    .update(outgoingEmails)
    .set({ ...fields, updated_at: nowIso() })
    .where(and(eq(outgoingEmails.id, id), from && eq(outgoingEmails.status, from)))
    .run();
  return Number(result.changes) > 0;
}

export function sequenceEmails(sequenceId: number): OutgoingRow[] {
  return db()
    .select()
    .from(outgoingEmails)
    .where(eq(outgoingEmails.sequence_id, sequenceId))
    .orderBy(outgoingEmails.id)
    .all();
}

/** Cancels the emails of a sequence that haven't gone out yet */
export function cancelPendingEmails(sequenceId: number, reason: string): void {
  db()
    .update(outgoingEmails)
    .set({ status: 'canceled', error: reason, updated_at: nowIso() })
    .where(
      and(
        eq(outgoingEmails.sequence_id, sequenceId),
        inArray(outgoingEmails.status, ['pending_approval', 'scheduled']),
      ),
    )
    .run();
}

/** A click send to a client, seen as an answered email: no sequence, never in test mode */
const DIRECT_ANSWERED = {
  // Both halves of a union have the same types: only the sends to a client are read here
  lead_id: sql<number>`${sentEmails.lead_id}`.as('lead_id'),
  sequence_id: sql<number | null>`NULL`.as('sequence_id'),
  dry_run: sql<number>`0`.as('dry_run'),
  to_address: sentEmails.to_address,
};
const AUTOMATIC_ANSWERED = {
  lead_id: outgoingEmails.lead_id,
  sequence_id: sql<number | null>`${outgoingEmails.sequence_id}`.as('sequence_id'),
  dry_run: outgoingEmails.dry_run,
  to_address: outgoingEmails.to_address,
};

/**
 * Email that carries one of these Message-IDs, whatever its state: if the client quotes it, they received it, even if
 * it was marked as failed after a cut in the middle of sending. Their “stop” counts just as much.
 */
export function emailByMessageIds(ids: readonly string[]): AnsweredEmail | null {
  if (ids.length === 0) return null;
  const emails = unionAll(
    db()
      .select({ ...AUTOMATIC_ANSWERED, at: outgoingEmails.created_at })
      .from(outgoingEmails)
      .where(inArray(lower(outgoingEmails.message_id), [...ids])),
    db()
      .select({ ...DIRECT_ANSWERED, at: sentEmails.created_at })
      .from(sentEmails)
      .where(
        and(
          isNotNull(sentEmails.lead_id),
          isNull(sentEmails.outgoing_id),
          inArray(lower(sentEmails.message_id), [...ids]),
        ),
      ),
  ).as('emails');
  return db().select().from(emails).orderBy(desc(emails.at)).limit(1).get() ?? null;
}

/** Last email sent to this address */
export function emailByRecipient(address: string): AnsweredEmail | null {
  const to = address.toLowerCase();
  const emails = unionAll(
    db()
      .select({ ...AUTOMATIC_ANSWERED, at: outgoingEmails.sent_at })
      .from(outgoingEmails)
      .where(and(eq(outgoingEmails.status, 'sent'), eq(lower(outgoingEmails.to_address), to))),
    db()
      .select({ ...DIRECT_ANSWERED, at: sentEmails.sent_at })
      .from(sentEmails)
      .where(
        and(
          isNotNull(sentEmails.lead_id),
          isNull(sentEmails.outgoing_id),
          isNotNull(sentEmails.sent_at),
          // Several addresses: “a@x, b@y”
          sql`instr(', ' || ${lower(sentEmails.to_address)} || ',', ${`, ${to},`}) > 0`,
        ),
      ),
  ).as('emails');
  return db().select().from(emails).orderBy(desc(emails.at)).limit(1).get() ?? null;
}

/**
 * Mailboxes this person can write to this client from: their preferred one first, otherwise the one of the last email,
 * otherwise their own
 */
export function mailboxesFor(
  leadId: number,
  user: { id: number; email: string } | null,
): MailboxRow[] {
  const preferred = preferredMailboxId(user?.id ?? null);
  const last = db()
    .select({ id: sentEmails.mailbox_id })
    .from(sentEmails)
    .where(and(eq(sentEmails.lead_id, leadId), isNotNull(sentEmails.sent_at)))
    .orderBy(desc(sentEmails.sent_at))
    .limit(1)
    .get();
  const rank = (row: MailboxRow) =>
    row.id === preferred
      ? 0
      : row.id === last?.id
        ? 1
        : row.address === user?.email.toLowerCase()
          ? 2
          : 3;
  return listMailboxRows()
    .filter((row) => row.active === 1)
    .sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}

/** At least one email actually sent (not in test mode) to this lead */
export function hasRealSends(leadId: number): boolean {
  return !!db()
    .select({ id: outgoingEmails.id })
    .from(outgoingEmails)
    .where(
      and(
        eq(outgoingEmails.lead_id, leadId),
        eq(outgoingEmails.status, 'sent'),
        eq(outgoingEmails.dry_run, 0),
      ),
    )
    .limit(1)
    .get();
}

type OutgoingViewRow = OutgoingRow & {
  mailbox_address: string | null;
  lead_name: string;
  current_subject: string | null;
};

function toOutgoingView(row: OutgoingViewRow): OutgoingEmailView {
  return {
    id: row.id,
    sequenceId: row.sequence_id,
    leadId: row.lead_id,
    leadName: row.lead_name,
    step: row.step,
    status: row.status,
    mailbox:
      row.mailbox_id !== null && row.mailbox_address
        ? { id: row.mailbox_id, address: row.mailbox_address }
        : null,
    to: row.to_address,
    subject: row.subject ?? row.current_subject ?? '',
    scheduledFor: row.scheduled_for,
    sentAt: row.sent_at,
    dryRun: row.dry_run === 1,
    error: row.error,
    createdAt: row.created_at,
  };
}

/** `where` and `order` can use the email (`outgoingEmails`) and its client (`liveLeads`) */
export function outgoingViews(
  where: SQL | undefined,
  order: SQL | SQLiteColumn,
  limit = 500,
): OutgoingEmailView[] {
  return db()
    .select({
      ...getColumns(outgoingEmails),
      mailbox_address: mailboxes.address,
      lead_name: coalesce<string>(
        liveLeads.name,
        liveLeads.website,
        liveLeads.email,
        sql`'Client ' || ${liveLeads.id}`,
      ),
      current_subject: texts.subject,
    })
    .from(outgoingEmails)
    .innerJoin(liveLeads, eq(liveLeads.id, outgoingEmails.lead_id))
    .leftJoin(mailboxes, eq(mailboxes.id, outgoingEmails.mailbox_id))
    .leftJoin(
      texts,
      and(eq(texts.lead_id, outgoingEmails.lead_id), eq(texts.kind, outgoingEmails.step)),
    )
    .where(where)
    .orderBy(order)
    .limit(limit)
    .all()
    .map(toOutgoingView);
}

export function sequenceView(row: SequenceRow): AutoSequenceView {
  const emails = outgoingViews(eq(outgoingEmails.sequence_id, row.id), outgoingEmails.id);
  const mailbox = row.mailbox_id !== null ? getMailboxRow(row.mailbox_id) : null;
  const next = emails.find((email) => email.status === 'scheduled' && email.scheduledFor);
  return {
    id: row.id,
    status: row.status,
    dryRun: row.dry_run === 1,
    trackOpens: row.track_opens === 1,
    mailbox: mailbox ? { id: mailbox.id, address: mailbox.address } : null,
    approvedAt: row.approved_at,
    startedAt: row.started_at,
    stoppedAt: row.stopped_at,
    stopReason: row.stop_reason,
    finishedAt: row.finished_at,
    next: next ? { step: next.step, scheduledFor: next.scheduledFor! } : null,
    emails,
  };
}

// ---- Received messages -----------------------------------------------------------------------------------------

export function inboundSeen(mailboxId: number, uidValidity: string, uid: number): boolean {
  return !!db()
    .select({ id: inboundEmails.id })
    .from(inboundEmails)
    .where(
      and(
        eq(inboundEmails.mailbox_id, mailboxId),
        eq(inboundEmails.uid_validity, uidValidity),
        eq(inboundEmails.uid, uid),
      ),
    )
    .limit(1)
    .get();
}

/** An alias and its mailbox, both added, fetch the same mail: it counts only once */
export function readInAnotherMailbox(mailboxId: number, messageId: string | null): boolean {
  return (
    !!messageId &&
    !!db()
      .select({ id: inboundEmails.id })
      .from(inboundEmails)
      .where(and(eq(inboundEmails.message_id, messageId), ne(inboundEmails.mailbox_id, mailboxId)))
      .limit(1)
      .get()
  );
}

export function insertInbound(input: {
  mailboxId: number;
  uid: number;
  uidValidity: string;
  messageId: string | null;
  kind: string;
  from: string | null;
  subject: string | null;
  excerpt: string | null;
  leadId: number | null;
  sequenceId: number | null;
  receivedAt: string | null;
}): void {
  db()
    .insert(inboundEmails)
    .values({
      mailbox_id: input.mailboxId,
      uid: input.uid,
      uid_validity: input.uidValidity,
      message_id: input.messageId,
      kind: input.kind,
      from_address: input.from,
      subject: input.subject,
      excerpt: input.excerpt,
      lead_id: input.leadId,
      sequence_id: input.sequenceId,
      received_at: input.receivedAt,
      created_at: nowIso(),
    })
    .onConflictDoNothing({
      target: [inboundEmails.mailbox_id, inboundEmails.uid_validity, inboundEmails.uid],
    })
    .run();
}
