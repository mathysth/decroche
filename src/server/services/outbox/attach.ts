/**
 * Manually attaching a received message to a client: it goes into their conversation, the address that sent it joins
 * their record, and the automatic sequence stops as for a reply. It does not show up in “To call today”: we have just
 * read it.
 */
import { and, eq, inArray, or } from 'drizzle-orm';

import { db, transaction } from '../../db/index.js';
import {
  addEvent,
  changeLeadEmails,
  getLeadRow,
  leadEmails,
  NotFoundError,
  updateLead,
} from '../../db/leads.js';
import { inboundEmails, leadEvents, liveLeads } from '../../db/schema/index.js';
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
const sameAs = ({
  messageId,
  mailboxId,
  uidValidity,
  uid,
}: Pick<ReceivedMail, 'mailboxId' | 'uidValidity' | 'uid' | 'messageId'>) =>
  or(
    messageId === null ? undefined : eq(inboundEmails.message_id, messageId),
    and(
      eq(inboundEmails.mailbox_id, mailboxId),
      eq(inboundEmails.uid_validity, uidValidity),
      eq(inboundEmails.uid, uid),
    ),
  );

/** `email`: the address to remember for them; null when nobody reads the one it comes from (“no-reply”) */
export function attachReceived(leadId: number, mail: ReceivedMail, email: string | null): Attached {
  return transaction(() => {
    const row = getLeadRow(leadId);
    const taken = db()
      .select({ id: inboundEmails.id })
      .from(inboundEmails)
      .innerJoin(liveLeads, eq(liveLeads.id, inboundEmails.lead_id))
      .where(sameAs(mail))
      .limit(1)
      .get();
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
      .update(inboundEmails)
      .set({ lead_id: leadId, kind: 'reply', subject: mail.subject || null })
      .where(sameAs(mail))
      .run();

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
      .update(inboundEmails)
      .set({ lead_id: null, kind: 'unmatched_reply', subject: null })
      .where(and(eq(inboundEmails.lead_id, leadId), sameAs(mail)))
      .run();
    if (!changes) throw new NotFoundError('This message is no longer linked to this client.');
    db()
      .delete(leadEvents)
      .where(
        and(
          eq(leadEvents.id, eventId),
          eq(leadEvents.lead_id, leadId),
          eq(leadEvents.kind, 'email_reply'),
        ),
      )
      .run();
    if (addedEmail) changeLeadEmails(getLeadRow(leadId), { remove: addedEmail });
  });
}

/** Messages attached one by one: Message-ID → client */
export function leadByMessageId(ids: readonly string[]): Map<string, number> {
  if (!ids.length) return new Map();
  const rows = db()
    .select({ id: inboundEmails.message_id, leadId: liveLeads.id })
    .from(inboundEmails)
    .innerJoin(liveLeads, eq(liveLeads.id, inboundEmails.lead_id))
    .where(inArray(inboundEmails.message_id, [...ids]))
    .all();
  return new Map(rows.map(({ id, leadId }) => [id!, leadId]));
}
