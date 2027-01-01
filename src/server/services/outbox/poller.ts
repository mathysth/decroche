/**
 * Reading the sending mailboxes over IMAP, every 5 minutes and on demand: each new inbox message is classified (reply,
 * “stop”, bounce, automatic reply) then attached to the sent e-mail it quotes (In-Reply-To / References, otherwise the
 * sender's address, or the refused address for a bounce). Idempotent: the last UID read is kept per mailbox (with its
 * UIDVALIDITY) and each message is processed only once. Messages are neither moved nor marked as read.
 */
import { simpleParser } from 'mailparser';

import type { PollReport } from '../../../shared/outbox.js';
import { config } from '../../config.js';
import { nowIso, transaction } from '../../db/index.js';
import { trackActivity } from '../../lib/activity.js';
import { encryptionKeyReady } from './crypto.js';
import {
  classifyInbound,
  embeddedMessageIds,
  excerptOf,
  failedRecipient,
  isPermanentFailure,
  parseHeaderBlock,
  referencedIds,
  replyText,
  type InboundKind,
  type InboundMessage,
} from './inbound.js';
import { connectionError, mailboxAccount, withImap } from './mailboxes.js';
import { receivedText } from './message.js';
import { onAutoReply, onBounce, onReply, onUnsubscribe } from './sequences.js';
import {
  inboundSeen,
  insertInbound,
  listMailboxRows,
  readInAnotherMailbox,
  emailByMessageIds,
  emailByRecipient,
  updateMailbox,
  type MailboxRow,
  type AnsweredEmail,
} from './store.js';

const MAX_MESSAGES_PER_POLL = 200;
const RAW_LIMIT = 300_000;

const log = (message: string) => console.log(`[decroche] lecture des boîtes : ${message}`);

interface Handled {
  kind: InboundKind | 'ignored';
}

/** What we get from a message, without touching the database */
interface ReadMessage {
  message: InboundMessage;
  messageId: string | null;
  receivedAt: string | null;
}

/** Message that mailparser rejects: headers and text read as is, so as not to miss a “stop” or a reply */
export function readRoughly(raw: string): ReadMessage {
  const headers = parseHeaderBlock(raw);
  const bodyStart = raw.search(/\r?\n\r?\n/);
  return {
    message: {
      from: /[^\s<>"]+@[^\s<>"]+/.exec(headers.from ?? '')?.[0].toLowerCase() ?? null,
      subject: headers.subject ?? null,
      text: bodyStart === -1 ? null : raw.slice(bodyStart).trim(),
      headers,
      raw,
      inReplyTo: headers['in-reply-to'] ?? null,
      references: headers.references?.split(/\s+/) ?? [],
    },
    messageId: headers['message-id'] ?? null,
    receivedAt: null,
  };
}

async function readMessage(source: Buffer): Promise<ReadMessage> {
  const raw = source.toString('utf8').slice(0, RAW_LIMIT);
  try {
    const parsed = await simpleParser(source);
    const date = parsed.date;
    return {
      message: {
        from: parsed.from?.value[0]?.address?.toLowerCase() ?? null,
        subject: parsed.subject ?? null,
        text: receivedText(parsed),
        headers: parseHeaderBlock(raw),
        raw,
        inReplyTo: parsed.inReplyTo ?? null,
        references: [parsed.references ?? []].flat(),
      },
      messageId: parsed.messageId ?? null,
      receivedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    };
  } catch (error) {
    log(`message mal formé, lu tel quel : ${error instanceof Error ? error.message : error}`);
    return readRoughly(raw);
  }
}

/** Effects of a message and its trace, as one block: if interrupted, it will be read again in full on the next pass */
function applyMessage(
  mailbox: MailboxRow,
  uidValidity: string,
  uid: number,
  { message, messageId, receivedAt }: ReadMessage,
): Handled {
  const { from, raw } = message;
  let kind: InboundKind | 'ignored' = classifyInbound(message);
  const excerpt = excerptOf(replyText(message.text));
  return transaction(() => {
    let target: AnsweredEmail | null = null;
    let bounced: string | null = null;
    if (from === mailbox.address || from === mailbox.login) kind = 'ignored';
    else if (readInAnotherMailbox(mailbox.id, messageId)) kind = 'ignored';
    else if (kind === 'bounce') {
      bounced = failedRecipient(message);
      // Delivery delay (the server retries): nothing to do
      if (!isPermanentFailure(raw)) kind = 'ignored';
      else
        target =
          (bounced ? emailByRecipient(bounced) : null) ??
          emailByMessageIds(embeddedMessageIds(raw));
      // Sent to several addresses: without knowing which one is refused, we block none
      if (target && !bounced && !target.to_address.includes(',')) bounced = target.to_address;
    } else {
      target = emailByMessageIds(referencedIds(message)) ?? (from ? emailByRecipient(from) : null);
    }
    if (target && kind !== 'ignored') {
      if (kind === 'reply') onReply(target, excerpt);
      else if (kind === 'unsubscribe') onUnsubscribe(target, excerpt);
      else if (kind === 'bounce' && bounced) onBounce(target, bounced);
      else if (kind === 'auto_reply') onAutoReply(target, excerpt);
    }
    insertInbound({
      mailboxId: mailbox.id,
      uid,
      uidValidity,
      messageId,
      kind: target ? kind : `unmatched_${kind}`,
      from,
      // Other people's mail is none of Décroche's business: it does not keep its text
      subject: target ? message.subject : null,
      excerpt: (target && excerpt) || null,
      leadId: target?.lead_id ?? null,
      sequenceId: target?.sequence_id ?? null,
      receivedAt,
    });
    return { kind: target ? kind : 'ignored' };
  });
}

/** Constraint, type or size refused (SQLite codes): the message's fault, not the database's */
const MESSAGE_SQLITE_ERRORS = [18, 19, 20];

/** Database busy, full, closed…: the message is not to blame, it will have to be read again */
export function isDatabaseOutage(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, errcode } = error as { code?: unknown; errcode?: unknown };
  if (code === 'ERR_INVALID_STATE') return true;
  return (
    code === 'ERR_SQLITE_ERROR' &&
    !(typeof errcode === 'number' && MESSAGE_SQLITE_ERRORS.includes(errcode & 0xff))
  );
}

/**
 * Processes a message. If it makes the tool fail on its own, it is noted as unreadable and reading continues: otherwise
 * it would block the mailbox forever. A database failure propagates: the message will be read again, no “stop” is lost.
 */
export async function handleMessage(
  mailbox: MailboxRow,
  uidValidity: string,
  uid: number,
  source: Buffer,
): Promise<Handled & { problem?: string }> {
  const read = await readMessage(source);
  try {
    return applyMessage(mailbox, uidValidity, uid, read);
  } catch (error) {
    if (isDatabaseOutage(error)) throw error;
    const from = read.message.from;
    log(
      `${mailbox.address} : message ${uid} illisible, passé · ${error instanceof Error ? error.message : error}`,
    );
    insertInbound({
      mailboxId: mailbox.id,
      uid,
      uidValidity,
      messageId: read.messageId,
      kind: 'unreadable',
      from,
      subject: read.message.subject,
      excerpt: null,
      leadId: null,
      sequenceId: null,
      receivedAt: read.receivedAt,
    });
    return {
      kind: 'ignored',
      problem: `Un message de ${from ?? 'expéditeur inconnu'} n’a pas pu être lu : ouvre-le dans la boîte.`,
    };
  }
}

async function pollMailbox(mailbox: MailboxRow, report: PollReport): Promise<void> {
  let account: ReturnType<typeof mailboxAccount> | undefined;
  try {
    // An unreadable password (the key has changed) shows up like other failures
    account = mailboxAccount(mailbox);
    await withImap(account, async (client) => {
      const lock = await client.getMailboxLock('INBOX');
      try {
        const box = client.mailbox;
        if (!box) throw new Error('Boîte de réception introuvable');
        const uidValidity = String(box.uidValidity);
        // UIDVALIDITY changed (mailbox recreated): we read again from when the mailbox was added, duplicates are
        // ignored
        let last = mailbox.imap_uid_validity === uidValidity ? mailbox.imap_last_uid : 0;
        const found =
          last === 0
            ? await client.search({ since: new Date(mailbox.created_at) }, { uid: true })
            : await client.search({ uid: `${last + 1}:*` }, { uid: true });
        const uids = (found || [])
          .filter((uid) => uid > last)
          .sort((a, b) => a - b)
          .slice(0, MAX_MESSAGES_PER_POLL);
        for (const uid of uids) {
          if (!inboundSeen(mailbox.id, uidValidity, uid)) {
            const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
            if (message && message.source) {
              report.messages += 1;
              const { kind, problem } = await handleMessage(
                mailbox,
                uidValidity,
                uid,
                message.source,
              );
              if (problem) report.errors.push(`${mailbox.address} : ${problem}`);
              if (kind === 'reply') report.replies += 1;
              if (kind === 'unsubscribe') report.unsubscribes += 1;
              if (kind === 'bounce') report.bounces += 1;
            }
          }
          last = uid;
          updateMailbox(mailbox.id, { imap_uid_validity: uidValidity, imap_last_uid: last });
        }
        if (uids.length === 0) updateMailbox(mailbox.id, { imap_uid_validity: uidValidity });
      } finally {
        lock.release();
      }
    });
    updateMailbox(mailbox.id, { last_poll_at: nowIso(), last_poll_ok: 1, last_poll_message: null });
  } catch (error) {
    const message = connectionError(error, account);
    updateMailbox(mailbox.id, {
      last_poll_at: nowIso(),
      last_poll_ok: 0,
      last_poll_message: message,
    });
    report.errors.push(`${mailbox.address} : ${message}`);
    log(`${mailbox.address} : ${message}`);
  }
}

let running: Promise<PollReport> | null = null;

/** Checks all mailboxes (active or paused: replies still count), one check at a time */
export function pollMailboxes(): Promise<PollReport> {
  if (running) return running;
  const poll = async () => {
    const report: PollReport = {
      mailboxes: 0,
      messages: 0,
      replies: 0,
      unsubscribes: 0,
      bounces: 0,
      errors: [],
    };
    if (!encryptionKeyReady(config.mailboxEncryptionKey)) return report;
    for (const mailbox of listMailboxRows()) {
      report.mailboxes += 1;
      try {
        await pollMailbox(mailbox, report);
      } catch (error) {
        report.errors.push(
          `${mailbox.address} : ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return report;
  };
  running = trackActivity('lecture des boîtes', poll()).finally(() => {
    running = null;
  });
  return running;
}
