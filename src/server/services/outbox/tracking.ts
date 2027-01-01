/**
 * Emails sent from Décroche and their opens. Each send has an unguessable token in the address of its image. We keep
 * the dates and the number of opens, never the IP address or the device.
 */
import { randomBytes } from 'node:crypto';

import { and, desc, eq, gte, inArray, isNotNull, isNull, like, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/sqlite-core';

import { isAutomaticLoad, type EmailOpens } from '../../../shared/email-tracking.js';
import { config } from '../../config.js';
import { coalesce, excluded } from '../../db/functions.js';
import { db, nowIso } from '../../db/index.js';
import { inboundEmails, sentEmailOpens, sentEmails } from '../../db/schema/index.js';

export type SentEmailRow = typeof sentEmails.$inferSelect;

/** Recorded before leaving: if the message arrives despite a cut, its reply and its opens count */
export function trackEmail(input: {
  leadId: number | null;
  mailboxId: number;
  outgoingId: number | null;
  to: string;
  messageId: string;
  /** False: we keep the send to attach its reply, without tracking opens */
  track: boolean;
}): SentEmailRow {
  return (
    db()
      .insert(sentEmails)
      .values({
        lead_id: input.leadId,
        mailbox_id: input.mailboxId,
        outgoing_id: input.outgoingId,
        to_address: input.to,
        message_id: input.messageId,
        token: randomBytes(18).toString('base64url'),
        created_at: nowIso(),
        tracked: input.track ? 1 : 0,
      })
      // Retry of the same email: same token
      .onConflictDoUpdate({
        target: sentEmails.message_id,
        set: {
          to_address: excluded(sentEmails.to_address),
          tracked: excluded(sentEmails.tracked),
        },
      })
      .returning()
      .get()
  );
}

export function markTrackedSent(id: number, sentAt: string, eventId: number | null): void {
  db()
    .update(sentEmails)
    .set({ sent_at: sentAt, event_id: eventId })
    .where(eq(sentEmails.id, id))
    .run();
}

/** Refused by the sending server: it does not exist */
export function forgetTracked(id: number): void {
  db()
    .delete(sentEmails)
    .where(and(eq(sentEmails.id, id), isNull(sentEmails.sent_at)))
    .run();
}

/**
 * Public address of Décroche: the first one that is not this machine. Without it (locally), no image, as it would not
 * load for anyone.
 */
export function publicOrigin(hosts: readonly string[] = config.allowedHosts): string | null {
  const host = hosts.find((item) => item.includes('.') && !/^[\d.]+$|\.local(?:host)?$/.test(item));
  return host ? `https://${host}` : null;
}

export function pixelUrl({
  token,
  tracked,
}: Pick<SentEmailRow, 'token' | 'tracked'>): string | null {
  if (!tracked) return null;
  const origin = publicOrigin();
  return origin && `${origin}/i/${token}.gif`;
}

/** A mail client sometimes requests the same image several times while displaying it */
const SAME_OPEN_MS = 60_000;

export function recordOpen(token: string, userAgent: string | undefined, now = new Date()): void {
  const row = db().select().from(sentEmails).where(eq(sentEmails.token, token)).get();
  if (!row) return;
  const sentAt = row.sent_at ?? row.created_at;
  // Their reply quotes our message: the image would load every time we read it again
  const answered = db()
    .select({ id: inboundEmails.id })
    .from(inboundEmails)
    .where(
      and(
        gte(inboundEmails.created_at, sentAt),
        row.lead_id === null
          ? and(
              like(inboundEmails.kind, 'unmatched_%'),
              eq(inboundEmails.from_address, row.to_address),
            )
          : and(
              eq(inboundEmails.lead_id, row.lead_id),
              inArray(inboundEmails.kind, ['reply', 'unsubscribe']),
            ),
      ),
    )
    .limit(1)
    .get();
  if (answered) return;
  const at = now.toISOString();
  if (isAutomaticLoad(userAgent, now.getTime() - Date.parse(sentAt))) {
    db()
      .update(sentEmails)
      .set({ maybe_opened_at: coalesce<string>(sentEmails.maybe_opened_at, at) })
      .where(eq(sentEmails.id, row.id))
      .run();
    return;
  }
  if (row.last_opened_at && now.getTime() - Date.parse(row.last_opened_at) < SAME_OPEN_MS) return;
  db()
    .update(sentEmails)
    .set({
      opened_at: coalesce<string>(sentEmails.opened_at, at),
      last_opened_at: at,
      opens: sql`${sentEmails.opens} + 1`,
    })
    .where(eq(sentEmails.id, row.id))
    .run();
  db().insert(sentEmailOpens).values({ sent_email_id: row.id, at }).run();
}

/** The latest opens of this message, most recent first */
export function openLog(messageId: string): string[] {
  return db()
    .select({ at: sentEmailOpens.at })
    .from(sentEmailOpens)
    .innerJoin(sentEmails, eq(sentEmails.id, sentEmailOpens.sent_email_id))
    .where(and(eq(sentEmails.message_id, messageId), eq(sentEmails.tracked, 1)))
    .orderBy(desc(sentEmailOpens.at))
    .limit(20)
    .all()
    .map(({ at }) => at);
}

/** Opens of these messages; missing: sent from elsewhere, or without tracking */
export function opensByMessageId(ids: readonly string[]): Map<string, EmailOpens> {
  const rows = db()
    .select({
      id: sentEmails.message_id,
      sentAt: sentEmails.sent_at,
      openedAt: sentEmails.opened_at,
      lastOpenedAt: sentEmails.last_opened_at,
      opens: sentEmails.opens,
      maybeOpenedAt: sentEmails.maybe_opened_at,
    })
    .from(sentEmails)
    .where(
      and(
        eq(sentEmails.tracked, 1),
        isNotNull(sentEmails.sent_at),
        inArray(sentEmails.message_id, [...ids]),
      ),
    )
    .all();
  return new Map(rows.map(({ id, sentAt, ...opens }) => [id, { sentAt: sentAt!, ...opens }]));
}

/** Message-IDs already exchanged with them, oldest to newest, to reply in the same thread */
export function threadIds(leadId: number): string[] {
  const thread = unionAll(
    db()
      .select({ message_id: sentEmails.message_id, at: sentEmails.sent_at })
      .from(sentEmails)
      .where(and(eq(sentEmails.lead_id, leadId), isNotNull(sentEmails.sent_at))),
    db()
      .select({
        // Never null here, as the other half of the union
        message_id: sql<string>`${inboundEmails.message_id}`.as('message_id'),
        at: sql<string | null>`${inboundEmails.created_at}`.as('at'),
      })
      .from(inboundEmails)
      .where(
        and(
          eq(inboundEmails.lead_id, leadId),
          eq(inboundEmails.kind, 'reply'),
          isNotNull(inboundEmails.message_id),
        ),
      ),
  ).as('thread');
  return db()
    .select({ message_id: thread.message_id })
    .from(thread)
    .orderBy(thread.at)
    .all()
    .map(({ message_id }) => message_id)
    .slice(-10);
}
