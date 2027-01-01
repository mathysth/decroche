/**
 * Sending an e-mail from a mailbox: with its tracking image for the client, without it in “Sent messages”, so that
 * rereading your own message does not count as an open.
 */
import { randomUUID } from 'node:crypto';

import { needsStopLine } from '../../../shared/email-tracking.js';
import { MAILBOX_PROVIDERS } from '../../../shared/outbox.js';
import type { EmailKind, TextLanguage } from '../../../shared/types.js';
import { config } from '../../config.js';
import { assertContactable } from '../../db/dnc.js';
import { transaction } from '../../db/index.js';
import { getEvents, getLeadRow, leadIdentifiers } from '../../db/leads.js';
import { trackActivity } from '../../lib/activity.js';
import { ConflictError } from '../../lib/errors.js';
import { emailImage } from '../../modules/registry.js';
import { rawMessage, SmtpSender, type SmtpAccount } from '../senders/smtp.js';
import type { OutgoingEmail, SendResult } from '../senders/types.js';
import { encryptionKeyReady } from './crypto.js';
import { deliveryUnknown } from './delivery.js';
import { connectionError, mailboxAccount, sentFolder, withImap } from './mailboxes.js';
import { composeEmail, domainOf, withPixel } from './message.js';
import { errorText } from '../../db/functions.js';
import { getMailboxRow, type MailboxRow } from './store.js';
import { forgetTracked, markTrackedSent, pixelUrl, threadIds, trackEmail } from './tracking.js';

const log = (message: string) => console.log(`[decroche] sending: ${message}`);

/** Google itself files what goes out over SMTP; elsewhere, it is up to the sender to drop their copy */
async function keepCopy(account: SmtpAccount, email: OutgoingEmail): Promise<void> {
  if (MAILBOX_PROVIDERS[account.provider].keepsSent) return;
  try {
    const raw = await rawMessage(account, email);
    await withImap(account, async (client) => {
      const sent = await sentFolder(client);
      if (!sent) throw new Error('“Sent” folder not found');
      await client.append(sent, raw, ['\\Seen'], new Date());
    });
  } catch (error) {
    log(`copy not filed · ${account.address} · ${connectionError(error, account)}`);
  }
}

export async function deliver(
  account: SmtpAccount,
  email: OutgoingEmail,
  { pixel, dryRun }: { pixel: string | null; dryRun: boolean },
): Promise<SendResult> {
  const result = await new SmtpSender(account, { dryRun }).send({
    ...email,
    html: email.html && pixel ? withPixel(email.html, pixel) : email.html,
  });
  // Sent: the copy is filed alongside, without making the sending wait or fail
  if (result.mode === 'sent') void trackActivity('copying an email', keepCopy(account, email));
  return result;
}

const leaving = new Set<number>();

export interface DirectEmail {
  leadId: number;
  mailboxId: number;
  /** One of the four messages of the sequence, or null for a free-form message */
  kind: EmailKind | null;
  to: string;
  subject: string;
  body: string;
  language: TextLanguage;
  /** Know whether they open it */
  track: boolean;
  /** `Message-ID` of the thread being replied to; without them, a reply follows the last exchange with them */
  thread?: readonly string[];
}

/** Sending on click, right away and for real: test mode only concerns automatic sendings */
export async function sendNow(
  { leadId, mailboxId, kind, to, subject, body, language, track, thread }: DirectEmail,
  /** Writes the e-mail into the conversation and returns its row */
  record: (mailbox: MailboxRow, sentAt: string) => number,
): Promise<void> {
  assertContactable(leadIdentifiers(getLeadRow(leadId)));
  const mailbox = getMailboxRow(mailboxId);
  if (!mailbox || mailbox.active !== 1 || !encryptionKeyReady(config.mailboxEncryptionKey))
    throw new ConflictError('This mailbox is no longer active: pick another one.');
  if (!to) throw new ConflictError('I don’t have their email address: add it to their profile.');
  if (leaving.has(leadId)) throw new ConflictError('An email is already going out.');
  const account = mailboxAccount(mailbox);
  const messageId = `<${randomUUID()}@${domainOf(mailbox.address)}>`;
  const inThread = /^\s*re\s*:/i.test(subject) || (!!kind && kind !== 'email_after_call');
  const composed = composeEmail({
    step: kind ?? 'free',
    subject,
    body,
    firstSubject: null,
    language,
    image: emailImage(leadId),
    from: { address: mailbox.address, displayName: mailbox.display_name },
    to,
    messageId,
    previousMessageIds: thread?.length ? thread : inThread ? threadIds(leadId) : [],
    signature: mailbox.signature_html,
    stopLine: needsStopLine(getEvents(leadId)),
  });
  leaving.add(leadId);
  try {
    const tracked = trackEmail({ leadId, mailboxId, outgoingId: null, to, messageId, track });
    let sentAt: string;
    try {
      const result = await deliver(
        account,
        {
          leadId,
          to,
          subject: composed.subject,
          body: composed.text,
          html: composed.html,
          messageId,
          inReplyTo: composed.inReplyTo,
          references: composed.references,
          headers: composed.headers,
        },
        { pixel: pixelUrl(tracked), dryRun: false },
      );
      sentAt = result.mode === 'manual' ? new Date().toISOString() : result.sentAt;
    } catch (error) {
      const message = connectionError(error, account);
      log(`failed · client ${leadId} · ${message}`);
      if (deliveryUnknown(error))
        throw new ConflictError(
          'Connection lost while sending: it may have gone out. Check whether it arrived before trying again.',
        );
      forgetTracked(tracked.id);
      throw new ConflictError(`The email didn’t go out: ${message}`);
    }
    try {
      transaction(() => markTrackedSent(tracked.id, sentAt, record(mailbox, sentAt)));
    } catch (error) {
      log(`sent but not recorded properly · client ${leadId} · ${errorText(error)}`);
      markTrackedSent(tracked.id, sentAt, null);
      throw new ConflictError(
        'The email went out, but I couldn’t add it to the conversation: don’t send it again.',
      );
    }
    log(`sent · client ${leadId} · ${kind ?? 'free-form message'} · ${mailbox.address}`);
  } finally {
    leaving.delete(leadId);
  }
}
