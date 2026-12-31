/**
 * E-mails partis de Décroche et leurs ouvertures. Chaque envoi a un jeton impossible à deviner, dans l'adresse de son
 * image. On garde les dates et le nombre d'ouvertures, jamais l'adresse IP ni l'appareil.
 */
import { randomBytes } from 'node:crypto';

import { isAutomaticLoad, type EmailOpens } from '../../../shared/email-tracking.js';
import { config } from '../../config.js';
import { db, nowIso } from '../../db/index.js';

export interface SentEmailRow {
  id: number;
  /** null : une réponse à quelqu'un qui n'est pas un client */
  lead_id: number | null;
  mailbox_id: number | null;
  /** E-mail de la suite automatique ; null pour un envoi au clic */
  outgoing_id: number | null;
  /** Ligne de la conversation ; null tant qu'il n'est pas parti */
  event_id: number | null;
  /** Plusieurs adresses : séparées par des virgules */
  to_address: string;
  message_id: string;
  token: string;
  created_at: string;
  sent_at: string | null;
  opened_at: string | null;
  last_opened_at: string | null;
  opens: number;
  maybe_opened_at: string | null;
  /** 0 : parti sans image, on ne saura pas s'il l'ouvre */
  tracked: number;
}

/** Noté avant le départ : si le message arrive malgré une coupure, sa réponse et ses ouvertures comptent */
export function trackEmail(input: {
  leadId: number | null;
  mailboxId: number;
  outgoingId: number | null;
  to: string;
  messageId: string;
  /** Faux : on garde l'envoi pour rattacher sa réponse, sans suivre l'ouverture */
  track: boolean;
}): SentEmailRow {
  // Nouvel essai du même e-mail : même jeton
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

/** Refusé par le serveur d'envoi : il n'existe pas */
export function forgetTracked(id: number): void {
  db().prepare('DELETE FROM sent_emails WHERE id = ? AND sent_at IS NULL').run(id);
}

/**
 * Adresse publique de Décroche : la première qui n'est pas cette machine. Sans elle (en local), pas d'image, elle ne se
 * chargerait chez personne.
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

/** Une messagerie redemande parfois la même image plusieurs fois à l'affichage */
const SAME_OPEN_MS = 60_000;

export function recordOpen(token: string, userAgent: string | undefined, now = new Date()): void {
  const row = db().prepare('SELECT * FROM sent_emails WHERE token = ?').get(token) as
    SentEmailRow | undefined;
  if (!row) return;
  const sentAt = row.sent_at ?? row.created_at;
  // Sa réponse cite notre message : l'image se chargerait chaque fois que nous la relisons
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

/** Les dernières ouvertures de ce message, la plus récente d'abord */
export function openLog(messageId: string): string[] {
  const rows = db()
    .prepare(
      `SELECT log.at FROM sent_email_opens AS log JOIN sent_emails AS email ON email.id = log.sent_email_id
       WHERE email.message_id = ? AND email.tracked = 1 ORDER BY log.at DESC LIMIT 20`,
    )
    .all(messageId) as { at: string }[];
  return rows.map(({ at }) => at);
}

/** Ouvertures de ces messages ; absent : parti d'ailleurs, ou sans suivi */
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

/** Message-ID déjà échangés avec lui, du plus ancien au plus récent, pour répondre dans le même fil */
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
