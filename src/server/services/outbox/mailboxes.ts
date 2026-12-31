/**
 * Boîtes d'envoi : ajout et modification (mot de passe d'application chiffré, jamais renvoyé), test de
 * connexion SMTP et IMAP. Le mot de passe n'est jamais écrit dans les
 * journaux ni dans les messages d'erreur.
 */
import { ImapFlow } from 'imapflow';

import {
  MAILBOX_PROVIDERS,
  type MailboxProvider,
  type MailboxTestResult,
} from '../../../shared/outbox.js';
import { config } from '../../config.js';
import { db, nowIso } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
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

/** L'adresse de la vraie boîte, la même pour tous ses alias */
export const loginOf = (row: MailboxRow): string => row.login ?? row.address;

/** Compte SMTP/IMAP d'une boîte, mot de passe déchiffré (à ne garder que le temps de la connexion) */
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
 * Le mot de passe d'application Google s'affiche par blocs de quatre : les espaces sont retirés. Celui d'une autre boîte
 * est choisi par son propriétaire, on n'y touche pas.
 */
export function cleanPassword(value: string, provider: MailboxProvider): string {
  return provider === 'google' ? value.replace(/\s+/g, '') : value;
}

export function addMailbox(input: {
  provider: MailboxProvider;
  address: string;
  /** Adresse de la vraie boîte, quand `address` est un alias */
  login: string | null;
  displayName: string;
  appPassword: string;
  dailyCap: number | null;
  /** Seule personne à pouvoir la lire ; par défaut, celle qui l'ajoute */
  owner?: number | null;
}): number {
  const key = parseEncryptionKey(config.mailboxEncryptionKey);
  const address = normalizeEmail(input.address);
  if (!address) throw new ConflictError('Adresse de la boîte invalide.');
  const login = input.login ? normalizeEmail(input.login) : address;
  if (!login) throw new ConflictError('Adresse de connexion invalide.');
  if (db().prepare('SELECT 1 FROM mailboxes WHERE address = ?').get(address))
    throw new ConflictError('Cette boîte est déjà enregistrée.');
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

/** Une autre adresse de la même boîte : même mot de passe, même signature, son propre nom */
export function addAlias(id: number, input: { address: string; displayName: string }): number {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Boîte introuvable');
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
    /** HTML ; vide : plus de signature */
    signature?: string;
  },
): void {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Boîte introuvable');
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
  // Une boîte et ses alias n'ont qu'un mot de passe
  if (password)
    for (const other of listMailboxRows())
      if (other.id !== id && loginOf(other) === loginOf(row))
        updateMailbox(other.id, { password_enc: password, password_updated_at: nowIso() });
}

/** Message d'erreur lisible, sans jamais reprendre d'identifiant */
export function connectionError(error: unknown, account?: SmtpAccount): string {
  const raw = error instanceof Error ? error.message : String(error);
  const text = account ? raw.split(account.password).join('••••') : raw;
  if (/sender address rejected|not owned by|not allowed to send|send as/i.test(text))
    return 'Le serveur refuse d’envoyer depuis cette adresse : vérifie que c’est bien un alias de la boîte de connexion.';
  if (/invalid login|authenticationfailed|username and password not accepted|535|auth/i.test(text))
    return 'Identifiants refusés : vérifie l’adresse et le mot de passe (chez Google, un mot de passe d’application).';
  if (/timeout|timed out|ETIMEDOUT/i.test(text)) return 'Délai dépassé : serveur injoignable.';
  return text.slice(0, 300);
}

/** Une connexion IMAP ouverte : à celui qui la demande de la fermer */
export async function connectImap(account: SmtpAccount): Promise<ImapFlow> {
  const client = new ImapFlow({
    host: MAILBOX_PROVIDERS[account.provider].imap,
    port: 993,
    secure: true,
    auth: { user: account.login, pass: account.password },
    logger: false,
  });
  // Une erreur de socket après coup ne doit pas arrêter le serveur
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

/** Chemin de « Messages envoyés », qui change d'un hébergeur à l'autre */
export async function sentFolder(client: ImapFlow): Promise<string | null> {
  const folders = await client.list();
  const sent =
    folders.find((folder) => folder.specialUse === '\\Sent') ??
    folders.find((folder) => /^(?:INBOX\.)?Sent(?: Items| Messages)?$/i.test(folder.path));
  return sent?.path ?? null;
}

/** « Tester la boîte » : connexion SMTP (sans rien envoyer) et connexion IMAP */
export async function testMailbox(id: number): Promise<MailboxTestResult> {
  const row = getMailboxRow(id);
  if (!row) throw new NotFoundError('Boîte introuvable');
  const account = mailboxAccount(row);
  const hosts = MAILBOX_PROVIDERS[account.provider];
  const result: MailboxTestResult = {
    smtp: { ok: false, message: '' },
    imap: { ok: false, message: '' },
  };
  const transport = smtpTransport(account);
  try {
    await transport.verify();
    result.smtp = { ok: true, message: `Connexion SMTP réussie (${hosts.smtp}:465).` };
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
      message: `Connexion IMAP réussie (${hosts.imap}:993), ${count} message${count > 1 ? 's' : ''} dans la boîte de réception.`,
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
