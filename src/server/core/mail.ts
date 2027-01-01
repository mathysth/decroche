/**
 * The mailbox of the signed-in person, never someone else's, even for an administrator. Everything is called from a
 * page they opened: `server.js`, which also runs while they do something else, has no access to it.
 */
import { z } from 'zod';

import { formatter } from '../../shared/base/index.js';
import { languageOf } from '../../shared/email-tracking.js';
import { isAutomatic, type MailPlace, type Person, type WaitingMail } from '../../shared/mail.js';
import { normalizeEmail } from '../../shared/normalize.js';
import type { OutgoingEmailView } from '../../shared/outbox.js';
import { STATS_TIME_ZONE } from '../../shared/zoned.js';
import { assertContactable } from '../db/dnc.js';
import { AppError } from '../lib/errors.js';
import { identifiersOf } from '../lib/matching.js';
import { sendToLead } from '../routes/leads.js';
import { assertLeadAccess } from '../services/accounts/access.js';
import { salesScope } from '../services/accounts/context.js';
import { teamLanguage } from '../services/ai-instructions/language.js';
import { outboxResponse } from '../services/outbox/index.js';
import { ownMailboxes, sendOwnReply } from '../services/outbox/own-mail.js';
import {
  attachMail,
  clientByAddress,
  conversationOf,
  detachMail,
  listMail,
  mailFile,
  mailImages,
  mailLines,
  markMail,
  openMail,
  originOf,
  setShowsImages,
} from '../services/outbox/read-mail.js';
import { defineMethod, type CoreCaller, type CoreMethod } from './method.js';

const Id = z.number().int().positive();
const BoxId = Id.describe('given by mail.boxes');
const Folder = z.enum(['inbox', 'sent']).default('inbox').describe('received or sent');
const Place = { boxId: BoxId, folder: Folder, uid: Id };
const Received = { boxId: BoxId, uid: Id.describe('a received message') };
const Address = z.string().transform((text, context) => {
  const address = text.length > 254 ? null : normalizeEmail(text);
  if (!address) context.addIssue('invalid email address');
  return address ?? '';
});
const Text = z.string().trim().min(1).max(20_000);

const WHO =
  'client: { id: number; name: string } | null /* if the person can open it */; taken: boolean /* followed by someone else */';
const PERSON = '{ name: string; address: string }';
const LINE = `{ uid: number; folder: "inbox" | "sent"; messageId: string; references: string[] /* messageIds of the earlier messages in the thread */; from: ${PERSON}; to: (${PERSON})[]; subject: string; at: string; seen: boolean; answered: boolean; hasFiles: boolean; opens: { openedAt: string | null; lastOpenedAt: string | null; opens: number; maybeOpenedAt: string | null } | null /* null: received, or sent without tracking */; ${WHO} }`;

/** Linking also touches the record: reading its emails is not enough */
function assertWritesClients({ can }: CoreCaller, clientId: number): void {
  if (!can('clients:write'))
    throw new AppError('Add “clients:write” to permissions to link an email.', 403);
  assertLeadAccess(clientId);
}

/** “On December 30, 2026 at 14:05, Léa Martin <lea@…> wrote:”, in the language of the reply */
function introOf(at: string, { name, address }: Person, english: boolean): string {
  const when = formatter(english ? 'en' : 'fr').date(at, {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: STATS_TIME_ZONE,
  });
  const who = name ? `${name} <${address}>` : address;
  return english ? `On ${when}, ${who} wrote:` : `Le ${when}, ${who} a écrit :`;
}
const QUOTE_MAX = 20_000;
const MESSAGE_ID = /^<[^<>\s]+>$/;

interface Answer {
  from: number;
  subject: string;
  body: string;
  track: boolean;
}
const sent = (clientId: number | null, to: string) => ({ clientId, to });

async function reply(answer: Answer, { boxId, uid }: { boxId: number; uid: number }) {
  const { client, replyTo, messageId, ...origin } = await originOf(boxId, uid);
  const to = replyTo.address;
  if (!to) throw new AppError('This message has no address to reply to.', 409);
  const clientId = client && !isAutomatic(to) ? client.id : null;
  if (clientId)
    await sendToLead(clientId, {
      ...answer,
      mailboxId: answer.from,
      to: [to],
      // In this message's thread, not as a follow-on to another subject
      thread: [...origin.references, messageId].filter((id) => MESSAGE_ID.test(id)).slice(-50),
    });
  else
    await sendOwnReply({
      ...answer,
      to,
      inReplyTo: messageId || null,
      references: origin.references,
      quote: origin.text
        ? {
            intro: introOf(
              origin.at,
              origin.from,
              languageOf(answer.body, teamLanguage()) === 'en',
            ),
            text: origin.text.slice(0, QUOTE_MAX),
          }
        : null,
    });
  // Sent: failing to mark it must not make it look like a failure
  await markMail(boxId, uid, { answered: true }).catch(() => undefined);
  return sent(clientId, to);
}

async function write(answer: Answer, to: string) {
  const { client, taken } = clientByAddress(to);
  if (taken) throw new AppError('Someone else already follows this client.', 409);
  if (client) {
    await sendToLead(client.id, { ...answer, mailboxId: answer.from, to: [to] });
    return sent(client.id, to);
  }
  assertContactable(identifiersOf({ emails: [to] }));
  await sendOwnReply({ ...answer, to, inReplyTo: null, references: [], quote: null });
  return sent(null, to);
}

/** What is waiting in automatic sends, from one of their addresses or not yet assigned to a mailbox */
function waiting(): WaitingMail[] {
  const own = new Set(
    ownMailboxes().flatMap(({ addresses }) => addresses.map(({ address }) => address)),
  );
  const { recent, pending, scheduled } = outboxResponse(salesScope());
  const lines = (emails: OutgoingEmailView[], state: WaitingMail['state']) =>
    emails
      .filter(({ mailbox }) => !mailbox || own.has(mailbox.address))
      .map(({ id, leadId, leadName, subject, scheduledFor, error }) => ({
        id,
        state,
        clientId: leadId,
        clientName: leadName,
        subject,
        at: scheduledFor,
        error,
      }));
  return [
    ...lines(
      recent.filter(({ status }) => status === 'failed'),
      'failed',
    ),
    ...lines(pending, 'pending'),
    ...lines(scheduled, 'scheduled'),
  ];
}

const methods: CoreMethod[] = [
  defineMethod({
    name: 'mail.boxes',
    about:
      'The mailboxes of the signed-in person, their preferred one first, and the addresses they can write from. Empty: they haven’t connected a mailbox.',
    permission: 'mail:read',
    input: z.object({}),
    returns:
      '{ id: number; address: string; addresses: { id: number; address: string; displayName: string; preferred: boolean }[] }[]',
    run: () => ownMailboxes(),
  }),
  defineMethod({
    name: 'mail.list',
    about:
      'Forty messages, from newest to oldest, read from the mail provider. `more`: there are more, to request with `before`, the uid of the last one you got. `unread`: unread messages in the whole mailbox.',
    permission: 'mail:read',
    input: z.object({
      boxId: BoxId,
      folder: Folder,
      search: z.string().trim().max(200).default(''),
      unread: z.boolean().default(false).describe('only the unread ones'),
      opened: z
        .enum(['yes', 'no'])
        .nullable()
        .default(null)
        .describe('sent with tracking: opened, or not yet'),
      before: Id.nullable().default(null),
    }),
    returns: `{ lines: (${LINE})[]; unread: number; more: boolean }`,
    run: (query) => listMail(query),
  }),
  defineMethod({
    name: 'mail.lines',
    about: 'These received messages, without opening them. Those no longer there are missing.',
    permission: 'mail:read',
    input: z.object({ boxId: BoxId, uids: z.array(Id).min(1).max(100) }),
    returns: `(${LINE})[]`,
    run: ({ boxId, uids }) => mailLines(boxId, uids),
  }),
  defineMethod({
    name: 'mail.get',
    about:
      'A whole message. If it was received, it becomes read in the mailbox too. `html` comes from a stranger: show it with <Html>, never with v-html.',
    permission: 'mail:read',
    input: z.object(Place),
    returns: `${LINE} & { cc: (${PERSON})[]; replyTo: ${PERSON}; html: string; showImages: boolean; openLog: string[]; files: { index: number; name: string; size: number }[] }`,
    run: (place) => openMail(place),
  }),
  defineMethod({
    name: 'mail.thread',
    about:
      'What goes with a message: the rest of its thread, received and sent, and the other exchanges with the same person.',
    permission: 'mail:read',
    input: z.object(Place),
    returns: `{ thread: (${LINE})[]; others: (${LINE})[] }`,
    run: (place) => conversationOf(place),
  }),
  defineMethod({
    name: 'mail.images',
    about:
      'The web images of a message, to pass to <Html>. Reading them tells the sender that the message was opened: refused until the person has chosen to see them (mail.showImages).',
    permission: 'mail:read',
    input: z.object({ ...Place, urls: z.array(z.string().max(4000)).max(100) }),
    returns: 'Record<string, string> /* address → image */',
    run: ({ urls, ...place }) => mailImages(place, urls),
  }),
  defineMethod({
    name: 'mail.recipient',
    about: 'Who an address belongs to, before writing to it.',
    permission: 'mail:read',
    input: z.object({ address: Address }),
    returns: `{ ${WHO} }`,
    run: ({ address }) => clientByAddress(address),
  }),
  defineMethod({
    name: 'mail.waiting',
    about:
      'What hasn’t left yet from their automatic emails: refused (failed), to approve (pending), scheduled (scheduled). `at`: when it goes out; null, as soon as possible.',
    permission: 'mail:read',
    input: z.object({}),
    returns:
      '{ id: number; state: "failed" | "pending" | "scheduled"; clientId: number; clientName: string; subject: string; at: string | null; error: string | null }[]',
    run: waiting,
  }),
  defineMethod({
    name: 'mail.mark',
    about: 'Mark a received message as read or unread.',
    permission: 'mail:write',
    input: z.object({ ...Received, seen: z.boolean() }),
    returns: 'void',
    run: ({ boxId, uid, seen }) => markMail(boxId, uid, { seen }),
  }),
  defineMethod({
    name: 'mail.showImages',
    about: 'Show or hide the web images from this sender, for the signed-in person.',
    permission: 'mail:write',
    input: z.object({
      address: z.string().trim().toLowerCase().min(1).max(320),
      shown: z.boolean(),
    }),
    returns: 'void',
    run: ({ address, shown }) => setShowsImages(address, shown),
  }),
  defineMethod({
    name: 'mail.send',
    about:
      'Send an email right away, after a click: Décroche asks the person first. To a client, it leaves from their conversation and stays there. With `replyTo`, it answers that received message, in its thread. The signature is added on its own.',
    permission: 'mail:write',
    input: z.object({
      from: Id.describe('the id of an address from mail.boxes'),
      to: Address.optional().describe('not needed with replyTo'),
      replyTo: z.object(Received).optional(),
      subject: z.string().trim().max(300),
      body: Text,
      track: z.boolean().default(true).describe('find out whether they open it'),
    }),
    returns: '{ clientId: number | null; to: string }',
    run: ({ to, replyTo, ...answer }) => {
      if (!ownMailboxes().some(({ addresses }) => addresses.some(({ id }) => id === answer.from)))
        throw new AppError('Choose one of your active addresses to write from.', 409);
      if (replyTo) return reply(answer, replyTo);
      if (!to) throw new AppError('I need the address to write to.');
      if (!answer.subject) throw new AppError('Your email needs a subject.');
      return write(answer, to);
    },
  }),
  defineMethod({
    name: 'mail.attachToClient',
    about:
      'Put a received message in a client’s conversation, and its address on their record. What it returns is used to undo it. Also needs “clients:write”.',
    permission: 'mail:write',
    input: z.object({ ...Received, clientId: Id }),
    returns: '{ clientId: number; eventId: number; addedEmail: string | null }',
    run: ({ boxId, uid, clientId }, caller) => {
      assertWritesClients(caller, clientId);
      return attachMail(boxId, uid, clientId);
    },
  }),
  defineMethod({
    name: 'mail.detachFromClient',
    about: 'Undo mail.attachToClient, with what it returned.',
    permission: 'mail:write',
    input: z.object({
      ...Received,
      clientId: Id,
      eventId: Id,
      addedEmail: z.string().max(254).nullable(),
    }),
    returns: 'void',
    run: ({ boxId, uid, ...attachment }, caller) => {
      assertWritesClients(caller, attachment.clientId);
      return detachMail(boxId, uid, attachment);
    },
  }),
];
export const mail: CoreMethod[] = methods.map((method) => ({ ...method, pageOnly: true }));

/** An attachment, saved by the page around the module: it does not enter the module's code */
export function readAttachment(
  { can }: CoreCaller,
  place: MailPlace,
  index: number,
): Promise<{ name: string; content: Buffer }> {
  if (!can('mail:read'))
    throw new AppError('Add “mail:read” to permissions to open an attachment.', 403);
  return mailFile(place, index);
}
