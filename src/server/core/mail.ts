/**
 * La boîte e-mail de la personne connectée, jamais celle d'un autre, même pour un administrateur. Tout s'appelle depuis une
 * page qu'elle a ouverte : `server.js`, qui tourne aussi quand elle fait autre chose, n'y a pas accès.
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
const BoxId = Id.describe('donné par mail.boxes');
const Folder = z.enum(['inbox', 'sent']).default('inbox').describe('reçus ou envoyés');
const Place = { boxId: BoxId, folder: Folder, uid: Id };
const Received = { boxId: BoxId, uid: Id.describe('un message reçu') };
const Address = z.string().transform((text, context) => {
  const address = text.length > 254 ? null : normalizeEmail(text);
  if (!address) context.addIssue('adresse e-mail invalide');
  return address ?? '';
});
const Text = z.string().trim().min(1).max(20_000);

const WHO =
  'client: { id: number; name: string } | null /* si la personne peut l’ouvrir */; taken: boolean /* suivi par quelqu’un d’autre */';
const PERSON = '{ name: string; address: string }';
const LINE = `{ uid: number; folder: "inbox" | "sent"; messageId: string; references: string[] /* messageId d’avant dans le fil */; from: ${PERSON}; to: (${PERSON})[]; subject: string; at: string; seen: boolean; answered: boolean; hasFiles: boolean; opens: { openedAt: string | null; lastOpenedAt: string | null; opens: number; maybeOpenedAt: string | null } | null /* null : reçu, ou parti sans suivi */; ${WHO} }`;

/** Rattacher touche aussi à la fiche : lire ses e-mails ne suffit pas */
function assertWritesClients({ can }: CoreCaller, clientId: number): void {
  if (!can('clients:write'))
    throw new AppError('Ajoute « clients:write » à permissions pour rattacher un e-mail.', 403);
  assertLeadAccess(clientId);
}

/** « Le 30 décembre 2026 à 14:05, Léa Martin <lea@…> a écrit : », dans la langue de la réponse */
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
  if (!to) throw new AppError('Ce message n’a pas d’adresse à qui répondre.', 409);
  const clientId = client && !isAutomatic(to) ? client.id : null;
  if (clientId)
    await sendToLead(clientId, {
      ...answer,
      mailboxId: answer.from,
      to: [to],
      // Dans le fil de ce message, pas à la suite d'un autre sujet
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
            intro: introOf(origin.at, origin.from, languageOf(answer.body) === 'en'),
            text: origin.text.slice(0, QUOTE_MAX),
          }
        : null,
    });
  // Parti : ne pas savoir le marquer ne doit pas faire croire à un échec
  await markMail(boxId, uid, { answered: true }).catch(() => undefined);
  return sent(clientId, to);
}

async function write(answer: Answer, to: string) {
  const { client, taken } = clientByAddress(to);
  if (taken) throw new AppError('Quelqu’un d’autre suit déjà ce client.', 409);
  if (client) {
    await sendToLead(client.id, { ...answer, mailboxId: answer.from, to: [to] });
    return sent(client.id, to);
  }
  assertContactable(identifiersOf({ emails: [to] }));
  await sendOwnReply({ ...answer, to, inReplyTo: null, references: [], quote: null });
  return sent(null, to);
}

/** Ce qui attend dans les envois automatiques, d'une de ses adresses ou pas encore attribué à une boîte */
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
      'Les boîtes de la personne connectée, celle qu’elle préfère d’abord, et les adresses d’où elle peut écrire. Vide : elle n’a pas connecté de boîte.',
    permission: 'mail:read',
    input: z.object({}),
    returns:
      '{ id: number; address: string; addresses: { id: number; address: string; displayName: string; preferred: boolean }[] }[]',
    run: () => ownMailboxes(),
  }),
  defineMethod({
    name: 'mail.list',
    about:
      'Quarante messages, du plus récent au plus ancien, lus chez l’hébergeur. `more` : il en reste, à demander avec `before`, l’uid du dernier reçu. `unread` : non lus dans toute la boîte.',
    permission: 'mail:read',
    input: z.object({
      boxId: BoxId,
      folder: Folder,
      search: z.string().trim().max(200).default(''),
      unread: z.boolean().default(false).describe('seulement les non lus'),
      opened: z
        .enum(['yes', 'no'])
        .nullable()
        .default(null)
        .describe('envoyés avec suivi : ouverts, ou pas encore'),
      before: Id.nullable().default(null),
    }),
    returns: `{ lines: (${LINE})[]; unread: number; more: boolean }`,
    run: (query) => listMail(query),
  }),
  defineMethod({
    name: 'mail.lines',
    about: 'Ces messages reçus, sans les ouvrir. Ceux qui n’y sont plus manquent.',
    permission: 'mail:read',
    input: z.object({ boxId: BoxId, uids: z.array(Id).min(1).max(100) }),
    returns: `(${LINE})[]`,
    run: ({ boxId, uids }) => mailLines(boxId, uids),
  }),
  defineMethod({
    name: 'mail.get',
    about:
      'Un message entier. Reçu, il devient lu dans la boîte aussi. `html` vient d’un inconnu : montre-le avec <Html>, jamais avec v-html.',
    permission: 'mail:read',
    input: z.object(Place),
    returns: `${LINE} & { cc: (${PERSON})[]; replyTo: ${PERSON}; html: string; showImages: boolean; openLog: string[]; files: { index: number; name: string; size: number }[] }`,
    run: (place) => openMail(place),
  }),
  defineMethod({
    name: 'mail.thread',
    about:
      'Autour d’un message : la suite de son fil, reçue et envoyée, et les autres échanges avec la même personne.',
    permission: 'mail:read',
    input: z.object(Place),
    returns: `{ thread: (${LINE})[]; others: (${LINE})[] }`,
    run: (place) => conversationOf(place),
  }),
  defineMethod({
    name: 'mail.images',
    about:
      'Les images du web d’un message, à passer à <Html>. Les lire dit à l’expéditeur qu’on a ouvert son message : refusé tant que la personne n’a pas voulu les voir (mail.showImages).',
    permission: 'mail:read',
    input: z.object({ ...Place, urls: z.array(z.string().max(4000)).max(100) }),
    returns: 'Record<string, string> /* adresse → image */',
    run: ({ urls, ...place }) => mailImages(place, urls),
  }),
  defineMethod({
    name: 'mail.recipient',
    about: 'À qui est une adresse, avant de lui écrire.',
    permission: 'mail:read',
    input: z.object({ address: Address }),
    returns: `{ ${WHO} }`,
    run: ({ address }) => clientByAddress(address),
  }),
  defineMethod({
    name: 'mail.waiting',
    about:
      'Ce qui n’est pas parti de ses envois automatiques : refusé (failed), à valider (pending), prévu (scheduled). `at` : quand il part ; null, dès que possible.',
    permission: 'mail:read',
    input: z.object({}),
    returns:
      '{ id: number; state: "failed" | "pending" | "scheduled"; clientId: number; clientName: string; subject: string; at: string | null; error: string | null }[]',
    run: waiting,
  }),
  defineMethod({
    name: 'mail.mark',
    about: 'Marque un message reçu comme lu ou non lu.',
    permission: 'mail:write',
    input: z.object({ ...Received, seen: z.boolean() }),
    returns: 'void',
    run: ({ boxId, uid, seen }) => markMail(boxId, uid, { seen }),
  }),
  defineMethod({
    name: 'mail.showImages',
    about: 'Montrer ou non les images du web de cet expéditeur, pour la personne connectée.',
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
      'Envoie tout de suite un e-mail, après un clic : Décroche demande d’abord à la personne. À un client, il part par sa conversation et y reste. Avec `replyTo`, il répond à ce message reçu, dans son fil. La signature s’ajoute toute seule.',
    permission: 'mail:write',
    input: z.object({
      from: Id.describe('l’id d’une adresse de mail.boxes'),
      to: Address.optional().describe('inutile avec replyTo'),
      replyTo: z.object(Received).optional(),
      subject: z.string().trim().max(300),
      body: Text,
      track: z.boolean().default(true).describe('savoir s’il l’ouvre'),
    }),
    returns: '{ clientId: number | null; to: string }',
    run: ({ to, replyTo, ...answer }) => {
      if (!ownMailboxes().some(({ addresses }) => addresses.some(({ id }) => id === answer.from)))
        throw new AppError('Choisis une de tes adresses en service pour écrire.', 409);
      if (replyTo) return reply(answer, replyTo);
      if (!to) throw new AppError('Il me faut l’adresse à qui écrire.');
      if (!answer.subject) throw new AppError('Il manque l’objet de ton e-mail.');
      return write(answer, to);
    },
  }),
  defineMethod({
    name: 'mail.attachToClient',
    about:
      'Range un message reçu dans la conversation d’un client, et son adresse sur sa fiche. Ce qu’il rend sert à annuler. Demande aussi « clients:write ».',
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
    about: 'Annule mail.attachToClient, avec ce qu’il a rendu.',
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

/** Une pièce jointe, enregistrée par la page autour du module : elle n'entre pas dans son code */
export function readAttachment(
  { can }: CoreCaller,
  place: MailPlace,
  index: number,
): Promise<{ name: string; content: Buffer }> {
  if (!can('mail:read'))
    throw new AppError('Ajoute « mail:read » à permissions pour ouvrir une pièce jointe.', 403);
  return mailFile(place, index);
}
