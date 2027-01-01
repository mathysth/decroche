/**
 * Sending mailboxes: adding and editing (app password encrypted, never returned), SMTP and IMAP connection test. The
 * password is never written to logs or error messages.
 */
import { eq } from 'drizzle-orm';
import { ImapFlow } from 'imapflow';

import {
  MAILBOX_PROVIDERS,
  type MailboxProvider,
  type MailboxTestResult,
} from '../../../shared/outbox.js';
import { config } from '../../config.js';
import { errorText } from '../../db/functions.js';
import { db, nowIso } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
import { mailboxes } from '../../db/schema/index.js';
import { normalizeEmail } from '../../../shared/normalize.js';
import { ConflictError } from '../../lib/errors.js';
import { currentUserId } from '../accounts/context.js';
import { smtpTransport, type SmtpAccount } from '../senders/smtp.js';
import { decryptSecret, encryptSecret, parseEncryptionKey } from './crypto.js';
import { sendingSettings } from './settings.js';
import {
  getMailboxRow,
  insertMailbox,
  listMailboxRows,
  updateMailbox,
  type MailboxRow,
} from './store.js';

/** The address of the actual mailbox, the same for all its aliases */
export const loginOf = (row: MailboxRow): string => row.login ?? row.address;

/** SMTP/IMAP account of a mailbox, password decrypted (keep only for the duration of the connection) */
export function mailboxAccount(row: MailboxRow): SmtpAccount {
  const key = parseEncryptionKey(config.mailboxEncryptionKey);
  return {
    provider: row.provider,
    address: row.address,
    login: loginOf(row),
    displayName: row.display_name,
    password: decryptSecret(row.password_enc, key),
  };
}

/**
 * The Google app password is displayed in blocks of four: spaces are removed. The password of another mailbox is chosen
 * by its owner, we don't touch it.
 */
export function cleanPassword(value: string, provider: MailboxProvider): string {
  return provider === 'google' ? value.replace(/\s+/g, '') : value;
}

export function addMailbox(input: {
  provider: MailboxProvider;
  address: string;
  /** Address of the actual mailbox, when `address` is an alias */
  login: string | null;
  displayName: string;
  appPassword: string;
  dailyCap: number | null;
  /** The only person who can read it; by default, the one who adds it */
  owner?: number | null;
}): number {
  const key = parseEncryptionKey(config.mailboxEncryptionKey);
  const address = normalizeEmail(input.address);
  if (!address) throw new ConflictError('Invalid mailbox address.');
  const login = input.login ? normalizeEmail(input.login) : address;
  if (!login) throw new ConflictError('Invalid sign-in address.');
  if (db().select({ id: mailboxes.id }).from(mailboxes).where(eq(mailboxes.address, address)).get())
    throw new ConflictError('This mailbox is already saved.');
  return insertMailbox({
    provider: input.provider,
    address,
    login: login === address ? null : login,
    displayName: input.displayName.trim(),
    passwordEnc: encryptSecret(cleanPassword(input.appPassword, input.provider), key),
    dailyCap: input.dailyCap ?? sendingSettings().defaultDailyCap,
    owner: input.owner === undefined ? currentUserId() : input.owner,
  });
}

/** Another address of the same mailbox: same password, same signature, its own name */
export function addAlias(id: number, input: { address: string; displayName: string }): number {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Mailbox not found');
  const alias = addMailbox({
    provider: row.provider,
    address: input.address,
    login: loginOf(row),
    displayName: input.displayName,
    appPassword: mailboxAccount(row).password,
    dailyCap: row.daily_cap,
    owner: row.owner_user_id,
  });
  updateMailbox(alias, { signature_html: row.signature_html });
  return alias;
}

export function editMailbox(
  id: number,
  input: {
    displayName?: string;
    appPassword?: string;
    dailyCap?: number;
    active?: boolean;
    /** HTML; empty: no more signature */
    signature?: string;
  },
): void {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Mailbox not found');
  const password =
    input.appPassword !== undefined
      ? encryptSecret(
          cleanPassword(input.appPassword, row.provider),
          parseEncryptionKey(config.mailboxEncryptionKey),
        )
      : undefined;
  updateMailbox(id, {
    display_name: input.displayName?.trim(),
    daily_cap: input.dailyCap,
    signature_html: input.signature === undefined ? undefined : input.signature.trim() || null,
    active: input.active === undefined ? undefined : input.active ? 1 : 0,
    password_enc: password,
    password_updated_at: password ? nowIso() : undefined,
  });
  // A mailbox and its aliases have only one password
  if (password)
    for (const other of listMailboxRows())
      if (other.id !== id && loginOf(other) === loginOf(row))
        updateMailbox(other.id, { password_enc: password, password_updated_at: nowIso() });
}

/** Readable error message, never repeating a credential */
export function connectionError(error: unknown, account?: SmtpAccount): string {
  const raw = errorText(error);
  const text = account ? raw.split(account.password).join('••••') : raw;
  if (/sender address rejected|not owned by|not allowed to send|send as/i.test(text))
    return 'The server refuses to send from this address: check that it is an alias of the sign-in mailbox.';
  if (/invalid login|authenticationfailed|username and password not accepted|535|auth/i.test(text))
    return 'Credentials refused: check the address and the password (an app password with Google).';
  if (/timeout|timed out|ETIMEDOUT/i.test(text)) return 'Timed out: server unreachable.';
  return text.slice(0, 300);
}

/** An open IMAP connection: whoever asks for it has to close it */
export async function connectImap(account: SmtpAccount): Promise<ImapFlow> {
  const client = new ImapFlow({
    host: MAILBOX_PROVIDERS[account.provider].imap,
    port: 993,
    secure: true,
    auth: { user: account.login, pass: account.password },
    logger: false,
  });
  // A socket error after the fact must not stop the server
  client.on('error', () => undefined);
  await client.connect();
  return client;
}

export async function withImap<T>(
  account: SmtpAccount,
  run: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  const client = await connectImap(account);
  try {
    return await run(client);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

/** Path of “Sent messages”, which changes from one host to another */
export async function sentFolder(client: ImapFlow): Promise<string | null> {
  const folders = await client.list();
  const sent =
    folders.find((folder) => folder.specialUse === '\\Sent') ??
    folders.find((folder) => /^(?:INBOX\.)?Sent(?: Items| Messages)?$/i.test(folder.path));
  return sent?.path ?? null;
}

/** “Test the mailbox”: SMTP connection (without sending anything) and IMAP connection */
export async function testMailbox(id: number): Promise<MailboxTestResult> {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Mailbox not found');
  const account = mailboxAccount(row);
  const hosts = MAILBOX_PROVIDERS[account.provider];
  const result: MailboxTestResult = {
    smtp: { ok: false, message: '' },
    imap: { ok: false, message: '' },
  };
  const transport = smtpTransport(account);
  try {
    await transport.verify();
    result.smtp = { ok: true, message: `SMTP connection successful (${hosts.smtp}:465).` };
  } catch (error) {
    result.smtp = { ok: false, message: connectionError(error, account) };
  } finally {
    transport.close();
  }
  try {
    const count = await withImap(account, async (client) => {
      const status = await client.status('INBOX', { messages: true });
      return status ? (status.messages ?? 0) : 0;
    });
    result.imap = {
      ok: true,
      message: `IMAP connection successful (${hosts.imap}:993), ${count} message(s) in the inbox.`,
    };
  } catch (error) {
    result.imap = { ok: false, message: connectionError(error, account) };
  }
  const ok = result.smtp.ok && result.imap.ok;
  updateMailbox(id, {
    last_check_at: nowIso(),
    last_check_ok: ok ? 1 : 0,
    last_check_message: ok ? null : [result.smtp, result.imap].find((part) => !part.ok)!.message,
  });
  return result;
}
