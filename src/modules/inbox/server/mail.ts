/** Lecture de la boîte, reçus et envoyés, au moment où on la demande */
import type { FetchMessageObject, ImapFlow, MessageStructureObject, SearchObject } from 'imapflow';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';

import {
  attachReceived,
  type Attached,
  detachReceived,
  inOwnMailbox,
  leadByMessageId,
  leadsByEmail,
  normalizeEmail,
  NotFoundError,
  openLog,
  opensByMessageId,
  receivedText,
  type OwnFolder,
  type ReceivedMail,
} from '../../../sdk/server.js';
import {
  personalAddress,
  type Attachment,
  type Conversation,
  type Mail,
  type MailLine,
  type MailPage,
  type NearbyMail,
  type Person,
} from '../shared/inbox.js';
import { threadsOf } from '../shared/threads.js';
import { showsImages } from './images.js';

const PAGE_SIZE = 40;
/** Au-delà, l'hébergeur lui-même refuse le message : rien d'aussi lourd n'arrive en principe */
const MAX_BYTES = 60 * 1024 * 1024;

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
      leadId:
        attached?.get(envelope?.messageId ?? '') ??
        others.map(({ address }) => leads.get(address)).find((id) => id) ??
        null,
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

export function listMail(
  boxId: number,
  { folder, search, unread, opened: wanted, before }: MailQuery,
): Promise<MailPage> {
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

async function read(
  client: ImapFlow,
  boxId: number,
  folder: OwnFolder,
  uid: number,
): Promise<OpenMail> {
  const validity = client.mailbox ? client.mailbox.uidValidity : '';
  const key = `${boxId}:${folder}:${validity}:${uid}`;
  // Les drapeaux changent, le message non
  const message = await client.fetchOne(String(uid), { ...LINE, size: true }, { uid: true });
  if (!message) throw new NotFoundError('Ce message n’est plus dans ta boîte.');
  const kept = opened.get(key);
  if (kept) return { message, parsed: kept.parsed };
  const full = await client.fetchOne(
    String(uid),
    { source: { maxLength: MAX_BYTES } },
    { uid: true },
  );
  if (!full || !full.source) throw new NotFoundError('Ce message n’est plus dans ta boîte.');
  const parsed = await simpleParser(full.source);
  opened.set(key, { message, parsed });
  if (opened.size > OPENED_MAX) opened.delete(opened.keys().next().value!);
  return { message, parsed };
}

/** Les images posées dans le texte y sont déjà : seul le reste s'enregistre à part */
const filesOf = (parsed: ParsedMail) => parsed.attachments.filter((file) => !file.related);

/** Ouvre un message ; reçu, il est marqué comme lu, dans la boîte aussi */
export function openMail(boxId: number, folder: OwnFolder, uid: number): Promise<Mail> {
  return inOwnMailbox(boxId, folder, async (client) => {
    const { message, parsed } = await read(client, boxId, folder, uid);
    const line = toLines([message], folder)[0]!;
    if (!line.seen && folder === 'inbox')
      await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
    return {
      ...line,
      seen: true,
      hasFiles: filesOf(parsed).length > 0,
      to: people(parsed.to),
      cc: people(parsed.cc),
      replyTo: people(parsed.replyTo)[0] ?? (line.from.address ? line.from : NOBODY),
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
export async function conversationOf(
  boxId: number,
  folder: OwnFolder,
  uid: number,
): Promise<Conversation> {
  const linesOf = async (client: ImapFlow, uids: number[], from: OwnFolder) =>
    uids.length
      ? toLines(await client.fetchAll(uids, LINE, { uid: true }), from).map((line): NearbyMail => ({
          ...line,
          folder: from,
        }))
      : [];
  const [mail] = await inOwnMailbox(boxId, folder, (client) => linesOf(client, [uid], folder));
  if (!mail) throw new NotFoundError('Ce message n’est plus dans ta boîte.');
  const address = (folder === 'sent' ? mail.to[0] : mail.from)?.address;
  const start = mail.references[0] ?? mail.messageId;

  const found = [mail];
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
      const twin = found.some((other) =>
        line.messageId
          ? other.messageId === line.messageId
          : other.folder === from && other.uid === line.uid,
      );
      if (!twin) found.push(line);
    }
  }
  const threads = threadsOf(found);
  const around = found
    .map((line, index) => ({ line, same: threads[index] === threads[0] }))
    .slice(1)
    .sort((a, b) => b.line.at.localeCompare(a.line.at));
  return {
    thread: around.filter(({ same }) => same).map(({ line }) => line),
    others: around
      .filter(({ line, same }) => {
        const people = line.folder === 'sent' ? line.to : [line.from];
        // La recherche de l'hébergeur trouve aussi les adresses qui contiennent celle-ci
        return !same && people.some((person) => person.address === address);
      })
      .map(({ line }) => line),
  };
}

export function mailFile(
  boxId: number,
  folder: OwnFolder,
  uid: number,
  index: number,
): Promise<{ name: string; content: Buffer }> {
  return inOwnMailbox(boxId, folder, async (client) => {
    const file = filesOf((await read(client, boxId, folder, uid)).parsed)[index];
    if (!file) throw new NotFoundError('Pièce jointe introuvable');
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

/** Ce qu'il faut du message d'origine pour que la réponse se range dans le même fil */
export interface Origin {
  replyTo: string;
  inReplyTo: string | null;
  references: string[];
  from: Person;
  at: string;
  text: string;
}

export function originOf(boxId: number, uid: number): Promise<Origin> {
  return inOwnMailbox(boxId, 'inbox', async (client) => {
    const { message, parsed } = await read(client, boxId, 'inbox', uid);
    const { from, at } = toLines([message], 'inbox')[0]!;
    return {
      replyTo: people(parsed.replyTo)[0]?.address ?? from.address,
      inReplyTo: parsed.messageId ?? null,
      references: [parsed.references ?? []].flat(),
      from,
      at,
      text: receivedText(parsed)?.trim() ?? '',
    };
  });
}

/** Où est ce message, et ce qu'on en garde quand on le rattache à un client */
function receivedOf(
  boxId: number,
  uid: number,
): Promise<{ mail: ReceivedMail; email: string | null }> {
  return inOwnMailbox(boxId, 'inbox', async (client) => {
    const { message, parsed } = await read(client, boxId, 'inbox', uid);
    const line = toLines([message], 'inbox')[0]!;
    return {
      mail: {
        mailboxId: boxId,
        uidValidity: String(client.mailbox ? client.mailbox.uidValidity : ''),
        uid,
        messageId: line.messageId || null,
        from: line.from.address,
        subject: line.subject,
        text: receivedText(parsed)?.trim() ?? '',
        at: line.at,
      },
      email: personalAddress({
        from: line.from,
        replyTo: people(parsed.replyTo)[0] ?? NOBODY,
      }),
    };
  });
}

export async function attachMail(boxId: number, uid: number, leadId: number): Promise<Attached> {
  const { mail, email } = await receivedOf(boxId, uid);
  return attachReceived(leadId, mail, normalizeEmail(email));
}
export async function detachMail(
  boxId: number,
  uid: number,
  { leadId, ...attached }: Attachment,
): Promise<void> {
  const { mail } = await receivedOf(boxId, uid);
  detachReceived(leadId, mail, attached);
}
