/**
 * Automatic sending of prospecting e-mails: starting background tasks and view of the “To send” page. Details in
 * sequences.ts (queue and approval), scheduler.ts (sending), poller.ts (mailbox reading).
 */
import { and, desc, eq, inArray } from 'drizzle-orm';

import type { AutoSequenceView, OutboxResponse } from '../../../shared/outbox.js';
import { config } from '../../config.js';
import { errorText } from '../../db/functions.js';
import { liveLeads, outgoingEmails } from '../../db/schema/index.js';
import { currentUserId } from '../accounts/context.js';
import { encryptionKeyReady } from './crypto.js';
import { pollMailboxes } from './poller.js';
import { sendDueEmails } from './scheduler.js';
import { sendingSettings } from './settings.js';
import {
  latestSequence,
  listMailboxRows,
  outgoingViews,
  preferredMailboxId,
  sequenceView,
  toMailboxView,
} from './store.js';

const SEND_INTERVAL_MS = 60_000;
const POLL_INTERVAL_MS = 5 * 60_000;

let started = false;

export function startOutbox(log: (message: string) => void): void {
  /** An error (database busy…) waits for the next pass instead of stopping the server */
  const runTask = (name: string, task: () => Promise<unknown>): void => {
    task().catch((error: unknown) => log(`${name} : ${errorText(error)}`));
  };
  if (started) return;
  started = true;
  if (!encryptionKeyReady(config.mailboxEncryptionKey))
    log(
      'MAILBOX_ENCRYPTION_KEY is missing or invalid: automatic email sending is off (manual sending only).',
    );
  const settings = sendingSettings();
  if (settings.dryRun) log('Automatic sending in test mode: no email really goes out.');
  setInterval(() => runTask('Sending emails', sendDueEmails), SEND_INTERVAL_MS).unref();
  setInterval(() => runTask('Reading mailboxes', pollMailboxes), POLL_INTERVAL_MS).unref();
  // First pass shortly after startup
  setTimeout(() => runTask('Sending emails', sendDueEmails), 5_000).unref();
  setTimeout(() => runTask('Reading mailboxes', pollMailboxes), 20_000).unref();
}

/** “To send” page; `scope`: only the leads of this account (salesperson) */
export function outboxResponse(scope: number | null = null): OutboxResponse {
  const settings = sendingSettings();
  const mine = scope === null ? undefined : eq(liveLeads.assigned_user_id, scope);
  const preferred = preferredMailboxId(currentUserId());
  return {
    settings,
    encryptionReady: encryptionKeyReady(config.mailboxEncryptionKey),
    mailboxes: listMailboxRows().map((row) => toMailboxView(row, settings, preferred)),
    pending: outgoingViews(
      and(eq(outgoingEmails.status, 'pending_approval'), mine),
      outgoingEmails.created_at,
    ),
    scheduled: outgoingViews(
      and(inArray(outgoingEmails.status, ['scheduled', 'sending']), mine),
      outgoingEmails.scheduled_for,
    ),
    recent: outgoingViews(
      and(inArray(outgoingEmails.status, ['sent', 'failed', 'canceled']), mine),
      desc(outgoingEmails.updated_at),
      50,
    ),
  };
}

/** Last automatic sequence of a lead, for its record */
export function leadSequenceView(leadId: number): AutoSequenceView | null {
  const row = latestSequence(leadId);
  return row ? sequenceView(row) : null;
}

/** At least one active mailbox and the encryption key: the “To send” queue is usable */
export function automaticSendingReady(): boolean {
  return (
    encryptionKeyReady(config.mailboxEncryptionKey) &&
    listMailboxRows().some((row) => row.active === 1)
  );
}

export { pollMailboxes } from './poller.js';
