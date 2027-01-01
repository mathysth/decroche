/**
 * Manually attaching a received message to a client: it goes into their conversation, the address that sent it joins
 * their record, and the automatic sequence stops as for a reply. It does not show up in “To call today”: we have just
 * read it.
 */
import { db, transaction } from '../../db/index.js';
import {
  addEvent,
  changeLeadEmails,
  getLeadRow,
  leadEmails,
  NotFoundError,
  updateLead,
} from '../../db/leads.js';
import { MAX_EMAILS } from '../../lib/emails.js';
import { ConflictError } from '../../lib/errors.js';
import { replyText } from './inbound.js';
import { stopOpenSequence } from './sequences.js';
import { insertInbound, openSequence } from './store.js';

const TEXT_MAX = 5000;

export interface ReceivedMail {
  /** Where it is: the mailbox, its UIDVALIDITY, its number */
  mailboxId: number;
  uidValidity: string;
  uid: number;
  messageId: string | null;
  from: string;
  subject: string;
  text: string;
  at: string;
}
/** What is needed to undo */
export interface Attached {
  eventId: number;
  /** Added to their record; null if it was already there */
  addedEmail: string | null;
}

/** The trace of this message: picked up by the mailbox or by one of its aliases, it is the same one */
const SAME =
  '((message_id IS NOT NULL AND message_id = ?) OR (mailbox_id = ? AND uid_validity = ? AND uid = ?))';
const sameAs = ({ messageId, mailboxId, uidValidity, uid }: ReceivedMail) =>
  [messageId, mailboxId, uidValidity, uid] as const;

/** `email`: the address to remember for them; null when nobody reads the one it comes from (“no-reply”) */
export function attachReceived(leadId: number, mail: ReceivedMail, email: string | null): Attached {
  return transaction(() => {
    const row = getLeadRow(leadId);
    const taken = db()
      .prepare(
        `SELECT 1 FROM inbound_emails JOIN live_leads AS leads ON leads.id = inbound_emails.lead_id WHERE ${SAME} LIMIT 1`,
      )
      .get(...sameAs(mail));
    if (taken) throw new ConflictError('This message is already linked to a client.');

    const known = leadEmails(row);
    const addedEmail = email && !known.includes(email) ? email : null;
    if (addedEmail) {
      if (known.length >= MAX_EMAILS)
        throw new ConflictError(
          `This client already has ${MAX_EMAILS} addresses: remove one first.`,
        );
      changeLeadEmails(row, { add: addedEmail });
    }

    const text = replyText(mail.text).slice(0, TEXT_MAX) || mail.subject || null;
    const eventId = addEvent(leadId, 'email_reply', text, mail.at);
    insertInbound({
      ...mail,
      kind: 'reply',
      excerpt: null,
      leadId,
      sequenceId: null,
      receivedAt: mail.at,
    });
    db()
      .prepare(`UPDATE inbound_emails SET lead_id = ?, kind = 'reply', subject = ? WHERE ${SAME}`)
      .run(leadId, mail.subject || null, ...sameAs(mail));

    if (row.awaiting_since && row.awaiting_since < mail.at)
      updateLead(leadId, { awaiting_since: null });
    const sequence = openSequence(leadId);
    if (sequence && sequence.created_at < mail.at) stopOpenSequence(leadId, 'replied');
    return { eventId, addedEmail };
  });
}

/** Attached to the wrong client: the message and its address leave their record. A stopped sequence stays stopped. */
export function detachReceived(
  leadId: number,
  mail: Pick<ReceivedMail, 'mailboxId' | 'uidValidity' | 'uid' | 'messageId'>,
  { eventId, addedEmail }: Attached,
): void {
  transaction(() => {
    const { changes } = db()
      .prepare(
        `UPDATE inbound_emails SET lead_id = NULL, kind = 'unmatched_reply', subject = NULL WHERE lead_id = ? AND ${SAME}`,
      )
      .run(leadId, mail.messageId, mail.mailboxId, mail.uidValidity, mail.uid);
    if (!changes) throw new NotFoundError('This message is no longer linked to this client.');
    db()
      .prepare("DELETE FROM lead_events WHERE id = ? AND lead_id = ? AND kind = 'email_reply'")
      .run(eventId, leadId);
    if (addedEmail) changeLeadEmails(getLeadRow(leadId), { remove: addedEmail });
  });
}

/** Messages attached one by one: Message-ID → client */
export function leadByMessageId(ids: readonly string[]): Map<string, number> {
  if (!ids.length) return new Map();
  const rows = db()
    .prepare(
      `SELECT message_id AS id, lead_id AS leadId FROM inbound_emails JOIN live_leads AS leads ON leads.id = lead_id
       WHERE message_id IN (${ids.map(() => '?').join(', ')})`,
    )
    .all(...ids) as { id: string; leadId: number }[];
  return new Map(rows.map(({ id, leadId }) => [id, leadId]));
}
