/**
 * Rattacher à la main un message reçu à un client : il entre dans sa conversation, l'adresse qui l'a envoyé rejoint sa
 * fiche, et la suite automatique s'arrête comme pour une réponse. Il n'arrive pas dans « À appeler aujourd'hui » : on vient
 * de le lire.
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
  /** Où il est : la boîte, son UIDVALIDITY, son numéro */
  mailboxId: number;
  uidValidity: string;
  uid: number;
  messageId: string | null;
  from: string;
  subject: string;
  text: string;
  at: string;
}
/** De quoi revenir en arrière */
export interface Attached {
  eventId: number;
  /** Ajoutée à sa fiche ; null si elle y était déjà */
  addedEmail: string | null;
}

/** La trace de ce message : relevé par la boîte ou par un de ses alias, c'est le même */
const SAME =
  '((message_id IS NOT NULL AND message_id = ?) OR (mailbox_id = ? AND uid_validity = ? AND uid = ?))';
const sameAs = ({ messageId, mailboxId, uidValidity, uid }: ReceivedMail) =>
  [messageId, mailboxId, uidValidity, uid] as const;

/** `email` : l'adresse à retenir pour lui ; null quand personne ne lit celle d'où ça vient (« no-reply ») */
export function attachReceived(leadId: number, mail: ReceivedMail, email: string | null): Attached {
  return transaction(() => {
    const row = getLeadRow(leadId);
    const taken = db()
      .prepare(
        `SELECT 1 FROM inbound_emails JOIN live_leads AS leads ON leads.id = inbound_emails.lead_id WHERE ${SAME} LIMIT 1`,
      )
      .get(...sameAs(mail));
    if (taken) throw new ConflictError('Ce message est déjà rattaché à un client.');

    const known = leadEmails(row);
    const addedEmail = email && !known.includes(email) ? email : null;
    if (addedEmail) {
      if (known.length >= MAX_EMAILS)
        throw new ConflictError(`Sa fiche a déjà ${MAX_EMAILS} adresses : retires-en une d’abord.`);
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

/** Rattaché au mauvais client : le message et son adresse quittent sa fiche. Une suite arrêtée le reste. */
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
    if (!changes) throw new NotFoundError('Ce message n’est plus rattaché à ce client.');
    db()
      .prepare("DELETE FROM lead_events WHERE id = ? AND lead_id = ? AND kind = 'email_reply'")
      .run(eventId, leadId);
    if (addedEmail) changeLeadEmails(getLeadRow(leadId), { remove: addedEmail });
  });
}

/** Messages rattachés un par un : Message-ID → client */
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
