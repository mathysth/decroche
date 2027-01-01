/**
 * Reading your mailbox, received and sent, at the moment you ask. Everything goes through `inOwnMailbox`: a mailbox
 * that does not belong to the signed-in person is “not found”, even for an administrator, and nothing is read without a
 * person.
 */
import { and, eq } from 'drizzle-orm';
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
import { mailImages as shownImages } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { currentUserId, salesScope } from '../accounts/context.js';
import { safeFetch } from '../scraper/fetcher.js';
import { attachReceived, detachReceived, leadByMessageId, type ReceivedMail } from './attach.js';
import { receivedText } from './message.js';
import { inOwnMailbox, type OwnFolder } from './own-mail.js';
import { openLog, opensByMessageId } from './tracking.js';

const PAGE_SIZE = 40;
/** Beyond that, the host itself rejects the message: nothing that heavy arrives in principle */
const MAX_BYTES = 60 * 1024 * 1024;

const GONE = 'This message is no longer in your mailbox.';
const NOBODY: Person = { name: '', address: '' };
const person = (value: { name?: string; address?: string } | undefined): Person => ({
  name: value?.name?.trim() ?? '',
  address: value?.address?.trim().toLowerCase() ?? '',
});
const people = (value: AddressObject | AddressObject[] | undefined): Person[] =>
  [value ?? []]
    .flat()
    .flatMap((group) => group.value)
    // “Team: a@…, b@…” is a group: its members are inside
    .flatMap((entry) => entry.group ?? [entry])
    .map(person)
    .filter(({ address }) => address);

function hasFiles(part: MessageStructureObject | undefined): boolean {
  if (!part) return false;
  return part.disposition === 'attachment' || (part.childNodes ?? []).some(hasFiles);
}

const idsIn = (text: string | undefined): string[] => text?.match(/<[^<>\s]+>/g) ?? [];

/** A client followed by someone else: we say it is taken, without saying who it is */
function clientOf(leadId: number | null | undefined): MailClient {
  if (!leadId || !isLiveLead(leadId)) return { client: null, taken: false };
  const { id, name, website, assigned_user_id: owner } = getLeadRow(leadId);
  const scope = salesScope();
  return scope === null || owner === scope
    ? { client: { id, name: name ?? website ?? `Client ${id}` }, taken: false }
    : { client: null, taken: true };
}
/** Who an address just typed belongs to */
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
  /** Sent with tracking: only those that were opened, or not yet */
  opened: 'yes' | 'no' | null;
  /** Only those that arrived before this one */
  before: number | null;
}

/** The host knows nothing about opens: we re-read the identifiers in batches until a page is full */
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
    // A kept connection only learns of new messages by talking to the server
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

/** These received messages, without opening them: those we have started replying to */
export function mailLines(boxId: number, uids: number[]): Promise<MailLine[]> {
  return inOwnMailbox(boxId, 'inbox', async (client) =>
    toLines(await client.fetchAll(uids, LINE, { uid: true }), 'inbox'),
  );
}

interface OpenMail {
  message: FetchMessageObject;
  parsed: ParsedMail;
}
/** The last ones opened: saving an attachment does not download the whole message again */
const opened = new Map<string, OpenMail>();
const OPENED_MAX = 4;

async function read(client: ImapFlow, { boxId, folder, uid }: MailPlace): Promise<OpenMail> {
  const validity = client.mailbox ? client.mailbox.uidValidity : '';
  const key = `${boxId}:${folder}:${validity}:${uid}`;
  // The flags change, the message does not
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

/** Images placed in the text are already there: only the rest is saved separately */
const filesOf = (parsed: ParsedMail) => parsed.attachments.filter((file) => !file.related);

/** To a client, never to the “no-reply” of the form that sent their message */
function replyToOf(parsed: ParsedMail, { from, client }: MailLine): Person {
  const replyTo = people(parsed.replyTo)[0] ?? from;
  const personal = client && personalAddress({ from, replyTo });
  return personal === from.address ? from : replyTo;
}

/** Opens a message; if received, it is marked as read, in the mailbox too */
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
        name: file.filename?.trim() || `file-${index + 1}`,
        size: file.size,
      })),
    };
  });
}

const NEARBY_MAX = 60;

/** Around a message: the rest of its thread, received and sent, then the other exchanges with the same person */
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
      // Written to yourself, a message is in both folders
      const twin = [mail, ...found].some((other) =>
        line.messageId
          ? other.messageId === line.messageId
          : other.folder === from && other.uid === line.uid,
      );
      if (!twin) found.push(line);
    }
  }
  found.sort((a, b) => b.at.localeCompare(a.at));

  // From the same thread: those an identifier links to it, step by step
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
      // The host's search also finds addresses that contain this one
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
    if (!file) throw new AppError('Attachment not found', 404);
    return { name: file.filename?.trim() || `file-${index + 1}`, content: file.content };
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

/* ---- Web images: they tell the sender that their message was opened -------------------------------------------------- */

const choiceOf = (userId: number, address: string) =>
  and(eq(shownImages.user_id, userId), eq(shownImages.address, address));

function showsImages(address: string): boolean {
  const userId = currentUserId();
  if (userId === null) return false;
  return !!db()
    .select({ address: shownImages.address })
    .from(shownImages)
    .where(choiceOf(userId, address))
    .get();
}

export function setShowsImages(address: string, shown: boolean): void {
  const userId = currentUserId();
  if (userId === null) return;
  if (shown)
    db()
      .insert(shownImages)
      .values({ user_id: userId, address, created_at: nowIso() })
      .onConflictDoNothing()
      .run();
  else db().delete(shownImages).where(choiceOf(userId, address)).run();
}

const IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGES_BYTES = 20 * 1024 * 1024;
/**
 * This message's images, read by the server: address → `data:`. Only those that are in it, and if the person chose to
 * see this sender's images. An image that does not come is just missing.
 */
export async function mailImages(
  place: MailPlace,
  urls: readonly string[],
): Promise<Record<string, string>> {
  const { from, html } = await inOwnMailbox(place.boxId, place.folder, async (client) => {
    const { message, parsed } = await read(client, place);
    return { from: person(message.envelope?.from?.[0]).address, html: parsed.html || '' };
  });
  if (!showsImages(from)) throw new AppError('This sender’s images are hidden.', 403);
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
        // Gone, too heavy, or on a private network
      }
  };
  await Promise.all(Array.from({ length: 8 }, next));
  return found;
}

/* ---- Reply, attach to a client ------------------------------------------------------------------------------------------ */

/** What is needed from the original message for the reply to land in the same thread */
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

/** Where this message is, and what we keep of it when attaching it to a client */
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
