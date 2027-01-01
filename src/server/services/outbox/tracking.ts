/**
 * Emails sent from Décroche and their opens. Each send has an unguessable token in the address of its image. We keep
 * the dates and the number of opens, never the IP address or the device.
 */
import { randomBytes } from 'node:crypto';

import { isAutomaticLoad, type EmailOpens } from '../../../shared/email-tracking.js';
import { config } from '../../config.js';
import { db, nowIso } from '../../db/index.js';

export interface SentEmailRow {
  id: number;
  /** null: a reply to someone who is not a client */
  lead_id: number | null;
  mailbox_id: number | null;
  /** Email of the automatic sequence; null for a click send */
  outgoing_id: number | null;
  /** Line of the conversation; null until it has gone out */
  event_id: number | null;
  /** Several addresses: comma-separated */
  to_address: string;
  message_id: string;
  token: string;
  created_at: string;
  sent_at: string | null;
  opened_at: string | null;
  last_opened_at: string | null;
  opens: number;
  maybe_opened_at: string | null;
  /** 0: sent without an image, we won't know whether they open it */
  tracked: number;
}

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
  // Retry of the same email: same token
  db()
    .prepare(
      `INSERT INTO sent_emails (lead_id, mailbox_id, outgoing_id, to_address, message_id, token, created_at, tracked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (message_id) DO UPDATE SET to_address = excluded.to_address, tracked = excluded.tracked`,
    )
    .run(
      input.leadId,
      input.mailboxId,
      input.outgoingId,
      input.to,
      input.messageId,
      randomBytes(18).toString('base64url'),
      nowIso(),
      input.track ? 1 : 0,
    );
  return db()
    .prepare('SELECT * FROM sent_emails WHERE message_id = ?')
    .get(input.messageId) as unknown as SentEmailRow;
}

export function markTrackedSent(id: number, sentAt: string, eventId: number | null): void {
  db()
    .prepare('UPDATE sent_emails SET sent_at = ?, event_id = ? WHERE id = ?')
    .run(sentAt, eventId, id);
}

/** Refused by the sending server: it does not exist */
export function forgetTracked(id: number): void {
  db().prepare('DELETE FROM sent_emails WHERE id = ? AND sent_at IS NULL').run(id);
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
  const row = db().prepare('SELECT * FROM sent_emails WHERE token = ?').get(token) as
    SentEmailRow | undefined;
  if (!row) return;
  const sentAt = row.sent_at ?? row.created_at;
  // Their reply quotes our message: the image would load every time we read it again
  const answered = db()
    .prepare(
      `SELECT 1 FROM inbound_emails WHERE created_at >= ? AND (
         (lead_id = ? AND kind IN ('reply', 'unsubscribe'))
         OR (? IS NULL AND kind LIKE 'unmatched_%' AND from_address = ?)) LIMIT 1`,
    )
    .get(sentAt, row.lead_id, row.lead_id, row.to_address);
  if (answered) return;
  const at = now.toISOString();
  if (isAutomaticLoad(userAgent, now.getTime() - Date.parse(sentAt))) {
    db()
      .prepare('UPDATE sent_emails SET maybe_opened_at = COALESCE(maybe_opened_at, ?) WHERE id = ?')
      .run(at, row.id);
    return;
  }
  if (row.last_opened_at && now.getTime() - Date.parse(row.last_opened_at) < SAME_OPEN_MS) return;
  db()
    .prepare(
      'UPDATE sent_emails SET opened_at = COALESCE(opened_at, ?), last_opened_at = ?, opens = opens + 1 WHERE id = ?',
    )
    .run(at, at, row.id);
  db().prepare('INSERT INTO sent_email_opens (sent_email_id, at) VALUES (?, ?)').run(row.id, at);
}

/** The latest opens of this message, most recent first */
export function openLog(messageId: string): string[] {
  const rows = db()
    .prepare(
      `SELECT log.at FROM sent_email_opens AS log JOIN sent_emails AS email ON email.id = log.sent_email_id
       WHERE email.message_id = ? AND email.tracked = 1 ORDER BY log.at DESC LIMIT 20`,
    )
    .all(messageId) as { at: string }[];
  return rows.map(({ at }) => at);
}

/** Opens of these messages; missing: sent from elsewhere, or without tracking */
export function opensByMessageId(ids: readonly string[]): Map<string, EmailOpens> {
  const rows = db()
    .prepare(
      `SELECT message_id AS id, sent_at AS sentAt, opened_at AS openedAt, last_opened_at AS lastOpenedAt, opens,
         maybe_opened_at AS maybeOpenedAt
       FROM sent_emails WHERE tracked = 1 AND sent_at IS NOT NULL AND message_id IN (${ids.map(() => '?').join(', ')})`,
    )
    .all(...ids) as unknown as (EmailOpens & { id: string })[];
  return new Map(rows.map(({ id, ...opens }) => [id, opens]));
}

/** Message-IDs already exchanged with them, oldest to newest, to reply in the same thread */
export function threadIds(leadId: number): string[] {
  const rows = db()
    .prepare(
      `SELECT message_id FROM (
         SELECT message_id, sent_at AS at FROM sent_emails WHERE lead_id = ? AND sent_at IS NOT NULL
         UNION ALL
         SELECT message_id, created_at AS at FROM inbound_emails
           WHERE lead_id = ? AND kind = 'reply' AND message_id IS NOT NULL)
       ORDER BY at`,
    )
    .all(leadId, leadId) as { message_id: string }[];
  return rows.map(({ message_id }) => message_id).slice(-10);
}
