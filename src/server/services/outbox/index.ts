/**
 * Envoi automatique des e-mails de prospection : démarrage des tâches de fond et vue de la page « À
 * envoyer ». Détails dans sequences.ts (file et validation), scheduler.ts (envoi), poller.ts (lecture des boîtes).
 */
import type { AutoSequenceView, OutboxResponse } from '../../../shared/outbox.js';
import { config } from '../../config.js';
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
  /** Une erreur (base occupée…) attend le prochain passage au lieu d'arrêter le serveur */
  const runTask = (name: string, task: () => Promise<unknown>): void => {
    task().catch((error: unknown) =>
      log(`${name} : ${error instanceof Error ? error.message : String(error)}`),
    );
  };
  if (started) return;
  started = true;
  if (!encryptionKeyReady(config.mailboxEncryptionKey))
    log(
      'MAILBOX_ENCRYPTION_KEY absente ou invalide : l’envoi automatique des e-mails est désactivé (envoi à la main seulement).',
    );
  const settings = sendingSettings();
  if (settings.dryRun) log('Envoi automatique en mode essai : aucun e-mail ne part vraiment.');
  setInterval(() => runTask('Envoi des e-mails', sendDueEmails), SEND_INTERVAL_MS).unref();
  setInterval(() => runTask('Lecture des boîtes', pollMailboxes), POLL_INTERVAL_MS).unref();
  // Premier passage peu après le démarrage
  setTimeout(() => runTask('Envoi des e-mails', sendDueEmails), 5_000).unref();
  setTimeout(() => runTask('Lecture des boîtes', pollMailboxes), 20_000).unref();
}

/** Page « À envoyer » ; `scope` : seulement les prospects de ce compte (commercial) */
export function outboxResponse(scope: number | null = null): OutboxResponse {
  const settings = sendingSettings();
  const mine = scope === null ? '' : ' AND leads.assigned_user_id = ?';
  const params = scope === null ? [] : [scope];
  const preferred = preferredMailboxId(currentUserId());
  return {
    settings,
    encryptionReady: encryptionKeyReady(config.mailboxEncryptionKey),
    mailboxes: listMailboxRows().map((row) => toMailboxView(row, settings, preferred)),
    pending: outgoingViews(
      `outgoing_emails.status = 'pending_approval'${mine}`,
      params,
      'outgoing_emails.created_at',
    ),
    scheduled: outgoingViews(
      `outgoing_emails.status IN ('scheduled', 'sending')${mine}`,
      params,
      'outgoing_emails.scheduled_for',
    ),
    recent: outgoingViews(
      `outgoing_emails.status IN ('sent', 'failed', 'canceled')${mine}`,
      params,
      'outgoing_emails.updated_at DESC',
      50,
    ),
  };
}

/** Dernière séquence automatique d'un prospect, pour sa fiche */
export function leadSequenceView(leadId: number): AutoSequenceView | null {
  const row = latestSequence(leadId);
  return row ? sequenceView(row) : null;
}

/** Au moins une boîte active et la clé de chiffrement : la file « À envoyer » est utilisable */
export function automaticSendingReady(): boolean {
  return (
    encryptionKeyReady(config.mailboxEncryptionKey) &&
    listMailboxRows().some((row) => row.active === 1)
  );
}

export { pollMailboxes } from './poller.js';
