/**
 * Lire sa boîte, reçus et envoyés, au moment où on le demande. Tout passe par `inOwnMailbox` : une boîte qui n'est pas à la
 * personne connectée est « introuvable », même pour un administrateur, et rien ne se lit sans personne.
 */
import type { FetchMessageObject, ImapFlow, MessageStructureObject, SearchObject } from 'imapflow';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';

import {
  personalAddress,
  type Conversation,
  type Mail,
  type MailAttachment,
  type MailClient,
  type MailLine,
  type MailPage,
  type MailPlace,
  type Person,
} from '../../../shared/mail.js';
import { normalizeEmail } from '../../../shared/normalize.js';
import { db, nowIso } from '../../db/index.js';
import { getLeadRow, isLiveLead, leadsByEmail } from '../../db/leads.js';
import { AppError } from '../../lib/errors.js';
import { currentUserId, salesScope } from '../accounts/context.js';
import { safeFetch } from '../scraper/fetcher.js';
import { attachReceived, detachReceived, leadByMessageId, type ReceivedMail } from './attach.js';
import { receivedText } from './message.js';
import { inOwnMailbox, type OwnFolder } from './own-mail.js';
import { openLog, opensByMessageId } from './tracking.js';

const PAGE_SIZE = 40;
/** Au-delà, l'hébergeur lui-même refuse le message : rien d'aussi lourd n'arrive en principe */
const MAX_BYTES = 60 * 1024 * 1024;

const GONE = 'Ce message n’est plus dans ta boîte.';
const NOBODY: Person = { name: '', address: '' };
const person = (value: { name?: string; address?: string } | undefined): Person => ({
  name: value?.name?.trim() ?? '',
  address: value?.address?.trim().toLowerCase() ?? '',
});
const people = (value: AddressObject | AddressObject[] | undefined): Person[] =>
  [value ?? []]
    .flat()
    .flatMap((group) => group.value)
    // « Équipe : a@…, b@… » est un groupe : ses membres sont dedans
    .flatMap((entry) => entry.group ?? [entry])
    .map(person)
    .filter(({ address }) => address);

function hasFiles(part: MessageStructureObject | undefined): boolean {
  if (!part) return false;
  return part.disposition === 'attachment' || (part.childNodes ?? []).some(hasFiles);
}

const idsIn = (text: string | undefined): string[] => text?.match(/<[^<>\s]+>/g) ?? [];

/** Un client suivi par quelqu'un d'autre : on dit qu'il est pris, sans dire qui il est */
function clientOf(leadId: number | null | undefined): MailClient {
  if (!leadId || !isLiveLead(leadId)) return { client: null, taken: false };
  const { id, name, website, assigned_user_id: owner } = getLeadRow(leadId);
  const scope = salesScope();
  return scope === null || owner === scope
    ? { client: { id, name: name ?? website ?? `Client ${id}` }, taken: false }
    : { client: null, taken: true };
}
/** À qui est une adresse qu'on vient de taper */
export const clientByAddress = (address: string): MailClient =>
  clientOf(leadsByEmail().get(address));

function toLines(messages: FetchMessageObject[], folder: OwnFolder): MailLine[] {
  const leads = leadsByEmail();
  const ids = messages.flatMap(({ envelope }) => envelope?.messageId ?? []);
  const attached = folder === 'inbox' ? leadByMessageId(ids) : null;
  const opens = folder === 'sent' && ids.length ? opensByMessageId(ids) : null;
  return messages.map(({ uid, envelope, flags, internalDate, bodyStructure, headers }) => {
    const from = person(envelope?.from?.[0]);
    const to = (envelope?.to ?? []).map(person).filter(({ address }) => address);
    const others = folder === 'sent' ? to : [from];
    return {
      uid,
      folder,
      messageId: envelope?.messageId ?? '',
      references: [...new Set([...idsIn(headers?.toString()), ...idsIn(envelope?.inReplyTo)])],
      from,
      to,
      subject: envelope?.subject?.trim() ?? '',
      at: new Date(internalDate ?? envelope?.date ?? 0).toISOString(),
      seen: flags?.has('\\Seen') ?? false,
      answered: flags?.has('\\Answered') ?? false,
      hasFiles: hasFiles(bodyStructure),
      opens: opens?.get(envelope?.messageId ?? '') ?? null,
      ...clientOf(
        attached?.get(envelope?.messageId ?? '') ??
          others.map(({ address }) => leads.get(address)).find((id) => id),
      ),
    };
  });
}

const LINE = {
  uid: true,
  envelope: true,
  flags: true,
  internalDate: true,
  bodyStructure: true,
  headers: ['references'],
};

export interface MailQuery {
  boxId: number;
  folder: OwnFolder;
  search: string;
  unread: boolean;
  /** Envoyés avec suivi : seulement ceux qu'on a ouverts, ou pas encore */
  opened: 'yes' | 'no' | null;
  /** Seulement ceux arrivés avant celui-ci */
  before: number | null;
}

/** L'hébergeur ne connaît pas les ouvertures : on relit les identifiants par paquets, jusqu'à remplir une page */
async function byOpening(client: ImapFlow, uids: number[], wanted: 'yes' | 'no') {
  const STEP = 200;
  const found: number[] = [];
  for (let at = 0; at < uids.length && found.length <= PAGE_SIZE; at += STEP) {
    const some = await client.fetchAll(
      uids.slice(at, at + STEP),
      { uid: true, envelope: true },
      { uid: true },
    );
    const opens = opensByMessageId(some.flatMap(({ envelope }) => envelope?.messageId ?? []));
    const kept = some.filter(({ envelope }) => {
      const known = opens.get(envelope?.messageId ?? '');
      return known && (wanted === 'yes') === !!known.openedAt;
    });
    found.push(...kept.map(({ uid }) => uid).sort((a, b) => b - a));
  }
  return found;
}

export function listMail({
  boxId,
  folder,
  search,
  unread,
  opened: wanted,
  before,
}: MailQuery): Promise<MailPage> {
  return inOwnMailbox(boxId, folder, async (client) => {
    // Une connexion gardée n'apprend les nouveaux messages qu'en parlant au serveur
    await client.noop();
    const unseen =
      (folder === 'inbox' && (await client.search({ seen: false }, { uid: true }))) || [];
    const all = search
      ? (await client.search(
          { ...(unread ? { seen: false } : {}), text: search },
          { uid: true },
        )) || []
      : unread
        ? unseen
        : (await client.search({ all: true }, { uid: true })) || [];
    const newest = all.filter((uid) => !before || uid < before).sort((a, b) => b - a);
    const uids = wanted && folder === 'sent' ? await byOpening(client, newest, wanted) : newest;
    const page = uids.slice(0, PAGE_SIZE);
    const messages = page.length ? await client.fetchAll(page, LINE, { uid: true }) : [];
    return {
      lines: toLines(messages, folder).sort((a, b) => b.uid - a.uid),
      unread: unseen.length,
      more: uids.length > page.length,
    };
  });
}

/** Ces messages reçus, sans les ouvrir : ceux auxquels on a commencé à répondre */
export function mailLines(boxId: number, uids: number[]): Promise<MailLine[]> {
  return inOwnMailbox(boxId, 'inbox', async (client) =>
    toLines(await client.fetchAll(uids, LINE, { uid: true }), 'inbox'),
  );
}

interface OpenMail {
  message: FetchMessageObject;
  parsed: ParsedMail;
}
/** Les derniers ouverts : enregistrer une pièce jointe ne retélécharge pas tout le message */
const opened = new Map<string, OpenMail>();
const OPENED_MAX = 4;

async function read(client: ImapFlow, { boxId, folder, uid }: MailPlace): Promise<OpenMail> {
  const validity = client.mailbox ? client.mailbox.uidValidity : '';
  const key = `${boxId}:${folder}:${validity}:${uid}`;
  // Les drapeaux changent, le message non
  const message = await client.fetchOne(String(uid), { ...LINE, size: true }, { uid: true });
  if (!message) throw new AppError(GONE, 404);
  const kept = opened.get(key);
  if (kept) return { message, parsed: kept.parsed };
  const full = await client.fetchOne(
    String(uid),
    { source: { maxLength: MAX_BYTES } },
    { uid: true },
  );
  if (!full || !full.source) throw new AppError(GONE, 404);
  const parsed = await simpleParser(full.source);
  opened.set(key, { message, parsed });
  if (opened.size > OPENED_MAX) opened.delete(opened.keys().next().value!);
  return { message, parsed };
}

/** Les images posées dans le texte y sont déjà : seul le reste s'enregistre à part */
const filesOf = (parsed: ParsedMail) => parsed.attachments.filter((file) => !file.related);

/** À un client, jamais au « no-reply » du formulaire qui a envoyé son message */
function replyToOf(parsed: ParsedMail, { from, client }: MailLine): Person {
  const replyTo = people(parsed.replyTo)[0] ?? from;
  const personal = client && personalAddress({ from, replyTo });
  return personal === from.address ? from : replyTo;
}

/** Ouvre un message ; reçu, il est marqué comme lu, dans la boîte aussi */
export function openMail(place: MailPlace): Promise<Mail> {
  const { boxId, folder, uid } = place;
  return inOwnMailbox(boxId, folder, async (client) => {
    const { message, parsed } = await read(client, place);
    const line = toLines([message], folder)[0]!;
    if (!line.seen && folder === 'inbox')
      await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
    return {
      ...line,
      seen: true,
      hasFiles: filesOf(parsed).length > 0,
      to: people(parsed.to),
      cc: people(parsed.cc),
      replyTo: replyToOf(parsed, line),
      html: parsed.html || parsed.textAsHtml || '',
      openLog: folder === 'sent' && line.messageId ? openLog(line.messageId) : [],
      showImages: showsImages(line.from.address),
      files: filesOf(parsed).map((file, index) => ({
        index,
        name: file.filename?.trim() || `fichier-${index + 1}`,
        size: file.size,
      })),
    };
  });
}

const NEARBY_MAX = 60;

/** Autour d'un message : la suite de son fil, reçue et envoyée, puis les autres échanges avec la même personne */
export async function conversationOf({ boxId, folder, uid }: MailPlace): Promise<Conversation> {
  const linesOf = async (client: ImapFlow, uids: number[], from: OwnFolder) =>
    uids.length ? toLines(await client.fetchAll(uids, LINE, { uid: true }), from) : [];
  const [mail] = await inOwnMailbox(boxId, folder, (client) => linesOf(client, [uid], folder));
  if (!mail) throw new AppError(GONE, 404);
  const address = (folder === 'sent' ? mail.to[0] : mail.from)?.address;
  const start = mail.references[0] ?? mail.messageId;

  const found: MailLine[] = [];
  for (const from of [folder, folder === 'sent' ? 'inbox' : 'sent'] as const) {
    const wanted: SearchObject[] = [
      ...(address ? [from === 'sent' ? { to: address } : { from: address }] : []),
      ...(start ? [{ header: { references: start } }, { header: { 'message-id': start } }] : []),
    ];
    if (!wanted.length) break;
    const lines = await inOwnMailbox(boxId, from, async (client) => {
      await client.noop();
      const uids =
        (await client.search(wanted.length > 1 ? { or: wanted } : wanted[0]!, { uid: true })) || [];
      return linesOf(client, uids.sort((a, b) => b - a).slice(0, NEARBY_MAX), from);
    });
    for (const line of lines) {
      // Écrit à soi-même, un message est dans les deux dossiers
      const twin = [mail, ...found].some((other) =>
        line.messageId
          ? other.messageId === line.messageId
          : other.folder === from && other.uid === line.uid,
      );
      if (!twin) found.push(line);
    }
  }
  found.sort((a, b) => b.at.localeCompare(a.at));

  // Du même fil : ceux qu'un identifiant relie à lui, de proche en proche
  const thread = new Set<MailLine>();
  const linked = [mail];
  const ids = new Set<string>();
  for (let line = linked.pop(); line; line = linked.pop()) {
    for (const id of [line.messageId, ...line.references]) if (id) ids.add(id);
    for (const other of found)
      if (!thread.has(other) && [other.messageId, ...other.references].some((id) => ids.has(id))) {
        thread.add(other);
        linked.push(other);
      }
  }
  return {
    thread: found.filter((line) => thread.has(line)),
    others: found.filter((line) => {
      const people = line.folder === 'sent' ? line.to : [line.from];
      // La recherche de l'hébergeur trouve aussi les adresses qui contiennent celle-ci
      return !thread.has(line) && people.some((person) => person.address === address);
    }),
  };
}

export function mailFile(
  place: MailPlace,
  index: number,
): Promise<{ name: string; content: Buffer }> {
  return inOwnMailbox(place.boxId, place.folder, async (client) => {
    const file = filesOf((await read(client, place)).parsed)[index];
    if (!file) throw new AppError('Pièce jointe introuvable', 404);
    return { name: file.filename?.trim() || `fichier-${index + 1}`, content: file.content };
  });
}

export function markMail(
  boxId: number,
  uid: number,
  marks: { seen?: boolean; answered?: true },
): Promise<void> {
  return inOwnMailbox(boxId, 'inbox', async (client) => {
    const at = String(uid);
    if (marks.seen === false) await client.messageFlagsRemove(at, ['\\Seen'], { uid: true });
    if (marks.seen) await client.messageFlagsAdd(at, ['\\Seen'], { uid: true });
    if (marks.answered) await client.messageFlagsAdd(at, ['\\Answered'], { uid: true });
  });
}

/* ---- Images du web : elles disent à l'expéditeur qu'on a ouvert son message ------------------------------------------ */

const showsImages = (address: string): boolean =>
  !!db()
    .prepare('SELECT 1 FROM mail_images WHERE user_id = ? AND address = ?')
    .get(currentUserId(), address);

export function setShowsImages(address: string, shown: boolean): void {
  if (shown)
    db()
      .prepare('INSERT OR IGNORE INTO mail_images (user_id, address, created_at) VALUES (?, ?, ?)')
      .run(currentUserId(), address, nowIso());
  else
    db()
      .prepare('DELETE FROM mail_images WHERE user_id = ? AND address = ?')
      .run(currentUserId(), address);
}

const IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGES_BYTES = 20 * 1024 * 1024;
/**
 * Les images de ce message, lues par le serveur : adresse → `data:`. Seulement celles qui y sont, et si la personne a voulu
 * voir celles de cet expéditeur. Une image qui ne vient pas manque, sans plus.
 */
export async function mailImages(
  place: MailPlace,
  urls: readonly string[],
): Promise<Record<string, string>> {
  const { from, html } = await inOwnMailbox(place.boxId, place.folder, async (client) => {
    const { message, parsed } = await read(client, place);
    return { from: person(message.envelope?.from?.[0]).address, html: parsed.html || '' };
  });
  if (!showsImages(from)) throw new AppError('Les images de cet expéditeur sont masquées.', 403);
  const written = html.replaceAll('&amp;', '&');
  const wanted = urls.filter((url) => written.includes(url));
  const found: Record<string, string> = {};
  let left = IMAGES_BYTES;
  const next = async (): Promise<void> => {
    for (let url = wanted.pop(); url !== undefined && left > 0; url = wanted.pop())
      try {
        const { contentType, body } = await safeFetch(
          url.replace(/^(?:https?:)?\/\//i, 'https://'),
          { maxBytes: IMAGE_BYTES, accept: 'image/*', contentTypes: ['image/'] },
        );
        left -= body.length;
        const type = /^image\/[a-z0-9.+-]+/.exec(contentType)?.[0];
        if (type && left > 0) found[url] = `data:${type};base64,${body.toString('base64')}`;
      } catch {
        // Disparue, trop lourde, ou sur un réseau privé
      }
  };
  await Promise.all(Array.from({ length: 8 }, next));
  return found;
}

/* ---- Répondre, rattacher à un client ------------------------------------------------------------------------------------ */

/** Ce qu'il faut du message d'origine pour que la réponse se range dans le même fil */
export interface Origin extends Pick<MailLine, 'from' | 'at' | 'messageId' | 'client'> {
  replyTo: Person;
  references: string[];
  text: string;
}

export function originOf(boxId: number, uid: number): Promise<Origin> {
  const place = { boxId, folder: 'inbox', uid } as const;
  return inOwnMailbox(boxId, 'inbox', async (client) => {
    const { message, parsed } = await read(client, place);
    const line = toLines([message], 'inbox')[0]!;
    return {
      ...line,
      replyTo: replyToOf(parsed, line),
      references: [parsed.references ?? []].flat(),
      text: receivedText(parsed)?.trim() ?? '',
    };
  });
}

/** Où est ce message, et ce qu'on en garde quand on le rattache à un client */
function receivedOf(
  boxId: number,
  uid: number,
): Promise<{ mail: ReceivedMail; email: string | null }> {
  const place = { boxId, folder: 'inbox', uid } as const;
  return inOwnMailbox(boxId, 'inbox', async (client) => {
    const { message, parsed } = await read(client, place);
    const { from, messageId, subject, at } = toLines([message], 'inbox')[0]!;
    return {
      mail: {
        mailboxId: boxId,
        uidValidity: String(client.mailbox ? client.mailbox.uidValidity : ''),
        uid,
        messageId: messageId || null,
        from: from.address,
        subject,
        text: receivedText(parsed)?.trim() ?? '',
        at,
      },
      email: personalAddress({ from, replyTo: people(parsed.replyTo)[0] ?? NOBODY }),
    };
  });
}

export async function attachMail(
  boxId: number,
  uid: number,
  clientId: number,
): Promise<MailAttachment> {
  const { mail, email } = await receivedOf(boxId, uid);
  return { clientId, ...attachReceived(clientId, mail, normalizeEmail(email)) };
}
export async function detachMail(
  boxId: number,
  uid: number,
  { clientId, ...attached }: MailAttachment,
): Promise<void> {
  const { mail } = await receivedOf(boxId, uid);
  detachReceived(clientId, mail, attached);
}
