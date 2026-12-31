/**
 * Départ d'un e-mail d'une boîte : avec son image de suivi chez le client, sans elle dans « Messages envoyés », pour que
 * relire son propre message ne compte pas comme une ouverture.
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
import { getMailboxRow, type MailboxRow } from './store.js';
import { forgetTracked, markTrackedSent, pixelUrl, threadIds, trackEmail } from './tracking.js';

const log = (message: string) => console.log(`[decroche] envoi : ${message}`);

/** Google range lui-même ce qui part en SMTP ; ailleurs, c'est à l'expéditeur de déposer sa copie */
async function keepCopy(account: SmtpAccount, email: OutgoingEmail): Promise<void> {
  if (MAILBOX_PROVIDERS[account.provider].keepsSent) return;
  try {
    const raw = await rawMessage(account, email);
    await withImap(account, async (client) => {
      const sent = await sentFolder(client);
      if (!sent) throw new Error('dossier « Messages envoyés » introuvable');
      await client.append(sent, raw, ['\\Seen'], new Date());
    });
  } catch (error) {
    log(`copie non rangée · ${account.address} · ${connectionError(error, account)}`);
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
  // Parti : la copie se range à côté, sans faire attendre ni échouer l'envoi
  if (result.mode === 'sent') void trackActivity('copie d’un e-mail', keepCopy(account, email));
  return result;
}

const leaving = new Set<number>();

export interface DirectEmail {
  leadId: number;
  mailboxId: number;
  /** Un des quatre messages de la suite, ou null pour un message libre */
  kind: EmailKind | null;
  to: string;
  subject: string;
  body: string;
  language: TextLanguage;
  /** Savoir s'il l'ouvre */
  track: boolean;
  /** `Message-ID` du fil auquel on répond ; sans eux, une réponse suit le dernier échange avec lui */
  thread?: readonly string[];
}

/** Envoi au clic, tout de suite et pour de vrai : le mode essai ne concerne que les envois automatiques */
export async function sendNow(
  { leadId, mailboxId, kind, to, subject, body, language, track, thread }: DirectEmail,
  /** Écrit l'e-mail dans la conversation et renvoie sa ligne */
  record: (mailbox: MailboxRow, sentAt: string) => number,
): Promise<void> {
  assertContactable(leadIdentifiers(getLeadRow(leadId)));
  const mailbox = getMailboxRow(mailboxId);
  if (!mailbox || mailbox.active !== 1 || !encryptionKeyReady(config.mailboxEncryptionKey))
    throw new ConflictError('Cette boîte d’envoi n’est plus en service : choisis-en une autre.');
  if (!to) throw new ConflictError('Je n’ai pas son adresse e-mail : ajoute-la à sa fiche.');
  if (leaving.has(leadId)) throw new ConflictError('Un e-mail est déjà en train de partir.');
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
      log(`échec · prospect ${leadId} · ${message}`);
      if (deliveryUnknown(error))
        throw new ConflictError(
          'Connexion coupée pendant l’envoi : il est peut-être parti. Regarde s’il est arrivé avant de recommencer.',
        );
      forgetTracked(tracked.id);
      throw new ConflictError(`L’e-mail n’est pas parti : ${message}`);
    }
    try {
      transaction(() => markTrackedSent(tracked.id, sentAt, record(mailbox, sentAt)));
    } catch (error) {
      log(
        `parti mais mal noté · prospect ${leadId} · ${error instanceof Error ? error.message : error}`,
      );
      markTrackedSent(tracked.id, sentAt, null);
      throw new ConflictError(
        'L’e-mail est parti, mais je n’ai pas pu le noter dans la conversation : ne le renvoie pas.',
      );
    }
    log(`envoyé · prospect ${leadId} · ${kind ?? 'message libre'} · ${mailbox.address}`);
  } finally {
    leaving.delete(leadId);
  }
}
