/**
 * Lire et répondre depuis sa boîte. Une boîte n'est ouverte qu'à son propriétaire : même un autre administrateur n'y a
 * pas accès. Les messages restent chez l'hébergeur, rien n'est copié dans la base.
 */
import { randomUUID } from 'node:crypto';

import type { ImapFlow } from 'imapflow';

import { config } from '../../config.js';
import { NotFoundError } from '../../db/leads.js';
import { AppError } from '../../../shared/errors.js';
import { ConflictError } from '../../lib/errors.js';
import { currentUserId } from '../accounts/context.js';
import type { SmtpAccount } from '../senders/smtp.js';
import { encryptionKeyReady } from './crypto.js';
import { deliver } from './deliver.js';
import { deliveryUnknown } from './delivery.js';
import { connectionError, connectImap, loginOf, mailboxAccount, sentFolder } from './mailboxes.js';
import { composeEmail, domainOf, escapeHtml, textToHtml } from './message.js';
import { listMailboxRows, preferredMailboxId, type MailboxRow } from './store.js';
import { forgetTracked, markTrackedSent, pixelUrl, trackEmail } from './tracking.js';

/** Une adresse d'où l'on peut répondre : la boîte ou un de ses alias */
export interface OwnAddress {
  id: number;
  address: string;
  displayName: string;
  preferred: boolean;
}
export interface OwnMailbox {
  id: number;
  address: string;
  /** Sans celles en pause : on lit toujours la boîte, on n'écrit plus de cette adresse */
  addresses: OwnAddress[];
}

function ownRows(): MailboxRow[] {
  const userId = currentUserId();
  if (userId === null || !encryptionKeyReady(config.mailboxEncryptionKey)) return [];
  return listMailboxRows().filter((row) => row.owner_user_id === userId);
}

/** Les boîtes de la personne connectée, chacune avec ses alias */
export function ownMailboxes(): OwnMailbox[] {
  const rows = ownRows();
  const preferred = preferredMailboxId(currentUserId());
  // Celle de l'adresse préférée s'ouvre d'abord
  const first = rows.filter((row) => row.id === preferred);
  return [...new Set([...first, ...rows].map(loginOf))].map((login) => {
    const addresses = rows.filter((row) => loginOf(row) === login);
    return {
      id: (addresses.find((row) => row.address === login) ?? addresses[0]!).id,
      address: login,
      addresses: addresses
        .filter((row) => row.active === 1)
        .map((row) => ({
          id: row.id,
          address: row.address,
          displayName: row.display_name,
          preferred: row.id === preferred,
        })),
    };
  });
}

function ownRow(id: number): MailboxRow {
  const row = ownRows().find((item) => item.id === id);
  if (!row) throw new NotFoundError('Boîte introuvable');
  return row;
}

/** Une connexion par boîte, gardée le temps qu'on lit : se reconnecter à chaque message prendrait une seconde */
const IDLE_MS = 2 * 60_000;
interface Line {
  client: Promise<ImapFlow>;
  timer: NodeJS.Timeout | null;
  users: number;
}
const lines = new Map<string, Line>();

function openLine(key: string, account: SmtpAccount): Line {
  const line: Line = { client: connectImap(account), timer: null, users: 0 };
  const forget = () => {
    if (lines.get(key) === line) lines.delete(key);
  };
  line.client.then((client) => client.on('close', forget), forget);
  lines.set(key, line);
  return line;
}

export type OwnFolder = 'inbox' | 'sent';

/** Le dossier « Envoyés » de chaque connexion, cherché une seule fois */
const sentPaths = new WeakMap<ImapFlow, string>();
async function pathOf(client: ImapFlow, folder: OwnFolder): Promise<string> {
  if (folder === 'inbox') return 'INBOX';
  const path = sentPaths.get(client) ?? (await sentFolder(client));
  if (!path) throw new ConflictError('Je ne trouve pas le dossier des messages envoyés.');
  sentPaths.set(client, path);
  return path;
}

async function useLine<T>(
  key: string,
  account: SmtpAccount,
  folder: OwnFolder,
  run: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  const kept = lines.get(key);
  const line = kept ?? openLine(key, account);
  line.users += 1;
  if (line.timer) clearTimeout(line.timer);
  try {
    const client = await line.client;
    const lock = await client.getMailboxLock(await pathOf(client, folder));
    try {
      return await run(client);
    } finally {
      lock.release();
    }
  } catch (error) {
    // La connexion gardée s'est fermée entre-temps : une nouvelle, une seule fois
    const client = await line.client.catch(() => null);
    if (!kept || client?.usable) throw error;
    if (lines.get(key) === line) lines.delete(key);
    return await useLine(key, account, folder, run);
  } finally {
    line.users -= 1;
    if (!line.users) {
      line.timer = setTimeout(() => {
        if (lines.get(key) === line) lines.delete(key);
        void line.client
          .then((client) => client.logout().catch(() => client.close()))
          .catch(() => {});
      }, IDLE_MS);
      line.timer.unref();
    }
  }
}

/** Fait quelque chose dans la boîte, dossier déjà ouvert. `run` peut être refait si la connexion se coupe. */
export async function inOwnMailbox<T>(
  id: number,
  folder: OwnFolder,
  run: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  const row = ownRow(id);
  const account = mailboxAccount(row);
  try {
    return await useLine(`${account.login} ${row.password_updated_at}`, account, folder, run);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new ConflictError(`Boîte illisible pour l’instant : ${connectionError(error, account)}`);
  }
}

export interface OwnReply {
  /** Adresse d'envoi : la boîte ou un alias */
  from: number;
  to: string;
  subject: string;
  body: string;
  /** Message-ID auquel on répond, et ceux du fil avant lui */
  inReplyTo: string | null;
  references: readonly string[];
  /** Le message d'origine, repris sous la signature */
  quote: { intro: string; text: string } | null;
  /** Savoir s'il l'ouvre */
  track: boolean;
}

/** Répond à quelqu'un qui n'est pas un client : signature, copie dans « Messages envoyés », ouverture suivie si on le veut */
export async function sendOwnReply(reply: OwnReply): Promise<void> {
  const row = ownRow(reply.from);
  if (row.active !== 1)
    throw new ConflictError('Cette boîte d’envoi n’est plus en service : choisis-en une autre.');
  const account = mailboxAccount(row);
  const messageId = `<${randomUUID()}@${domainOf(row.address)}>`;
  const composed = composeEmail({
    step: 'free',
    subject: reply.subject,
    body: reply.body,
    firstSubject: null,
    language: 'fr',
    image: null,
    from: { address: row.address, displayName: row.display_name },
    to: reply.to,
    messageId,
    previousMessageIds: [...reply.references, reply.inReplyTo ?? ''].filter(Boolean),
    signature: row.signature_html,
    stopLine: false,
  });
  const { quote } = reply;
  const tracked = trackEmail({
    leadId: null,
    mailboxId: row.id,
    outgoingId: null,
    to: reply.to,
    messageId,
    track: reply.track,
  });
  try {
    const result = await deliver(
      account,
      {
        leadId: 0,
        to: reply.to,
        subject: reply.subject,
        body: quote
          ? `${composed.text}\n${quote.intro}\n${quote.text.replace(/^/gm, '> ')}\n`
          : composed.text,
        html: quote
          ? `${composed.html}\n<p style="margin:24px 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#6b7280">${escapeHtml(quote.intro)}</p>\n<blockquote style="margin:0;padding-left:12px;border-left:2px solid #d0d7de;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#57606a">${textToHtml(quote.text)}</blockquote>`
          : composed.html,
        messageId,
        inReplyTo: composed.inReplyTo,
        references: composed.references,
      },
      { pixel: pixelUrl(tracked), dryRun: false },
    );
    markTrackedSent(
      tracked.id,
      result.mode === 'manual' ? new Date().toISOString() : result.sentAt,
      null,
    );
  } catch (error) {
    if (deliveryUnknown(error))
      throw new ConflictError(
        'Connexion coupée pendant l’envoi : il est peut-être parti. Regarde s’il est arrivé avant de recommencer.',
      );
    forgetTracked(tracked.id);
    throw new ConflictError(`L’e-mail n’est pas parti : ${connectionError(error, account)}`);
  }
}
