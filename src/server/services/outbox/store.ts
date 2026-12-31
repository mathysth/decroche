/**
 * Accès à la base de l'envoi automatique : boîtes d'envoi, séquences, e-mails de la file et messages reçus.
 * Le mot de passe chiffré d'une boîte ne sort jamais d'ici vers l'interface.
 */
import type {
  AutoSequenceView,
  MailboxProvider,
  MailboxView,
  OutgoingEmailView,
  OutgoingStatus,
  SendingSettings,
  SequenceStatus,
  StopReason,
} from '../../../shared/outbox.js';
import { SENDING_TIME_ZONE } from '../../../shared/outbox.js';
import type { EmailKind } from '../../../shared/types.js';
import { db, nowIso } from '../../db/index.js';
import { ConflictError } from '../../lib/errors.js';
import { capForDay, dayKey, zonedTime } from './schedule.js';

export interface MailboxRow {
  id: number;
  provider: MailboxProvider;
  address: string;
  /** Adresse de connexion quand `address` est un alias ; null : la même */
  login: string | null;
  signature_html: string | null;
  /** Seule personne à pouvoir lire ses messages ; null : personne */
  owner_user_id: number | null;
  display_name: string;
  password_enc: string;
  password_updated_at: string;
  daily_cap: number;
  active: number;
  started_at: string;
  imap_uid_validity: string | null;
  imap_last_uid: number;
  last_check_at: string | null;
  last_check_ok: number | null;
  last_check_message: string | null;
  last_poll_at: string | null;
  last_poll_ok: number | null;
  last_poll_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface SequenceRow {
  id: number;
  lead_id: number;
  mailbox_id: number | null;
  status: SequenceStatus;
  dry_run: number;
  /** Savoir s'il ouvre les e-mails de cette suite */
  track_opens: number;
  approved_at: string | null;
  /** Compte qui a validé l'envoi */
  approved_by_user_id: number | null;
  started_at: string | null;
  finish_after: string | null;
  finished_at: string | null;
  stopped_at: string | null;
  stop_reason: StopReason | null;
  created_at: string;
  updated_at: string;
}

/** Un e-mail parti auquel il répond, qu'il soit parti au clic ou tout seul */
export interface AnsweredEmail {
  lead_id: number;
  /** null : envoi au clic */
  sequence_id: number | null;
  dry_run: number;
  to_address: string;
}

export interface OutgoingRow {
  id: number;
  sequence_id: number;
  lead_id: number;
  step: EmailKind;
  mailbox_id: number | null;
  status: OutgoingStatus;
  to_address: string;
  subject: string | null;
  body: string | null;
  scheduled_for: string | null;
  sent_at: string | null;
  dry_run: number;
  message_id: string | null;
  attempts: number;
  error: string | null;
  created_at: string;
  updated_at: string;
}

// ---- Boîtes ----------------------------------------------------------------------------------------------------

export function listMailboxRows(): MailboxRow[] {
  return db().prepare('SELECT * FROM mailboxes ORDER BY id').all() as unknown as MailboxRow[];
}

export function getMailboxRow(id: number): MailboxRow | null {
  return (
    (db().prepare('SELECT * FROM mailboxes WHERE id = ?').get(id) as MailboxRow | undefined) ?? null
  );
}

export function insertMailbox(input: {
  provider: MailboxProvider;
  address: string;
  login: string | null;
  displayName: string;
  passwordEnc: string;
  dailyCap: number;
  owner: number | null;
}): number {
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO mailboxes (provider, address, login, display_name, password_enc, password_updated_at, daily_cap, active, started_at,
         created_at, updated_at, owner_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    )
    .run(
      input.provider,
      input.address,
      input.login,
      input.displayName,
      input.passwordEnc,
      now,
      input.dailyCap,
      now,
      now,
      now,
      input.owner,
    );
  return Number(result.lastInsertRowid);
}

type MailboxUpdate = Partial<
  Pick<
    MailboxRow,
    | 'display_name'
    | 'signature_html'
    | 'password_enc'
    | 'password_updated_at'
    | 'daily_cap'
    | 'active'
    | 'imap_uid_validity'
    | 'imap_last_uid'
    | 'last_check_at'
    | 'last_check_ok'
    | 'last_check_message'
    | 'last_poll_at'
    | 'last_poll_ok'
    | 'last_poll_message'
  >
>;

export function updateMailbox(id: number, fields: MailboxUpdate): void {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  entries.push(['updated_at', nowIso()]);
  db()
    .prepare(`UPDATE mailboxes SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, value]) => value as string | number | null), id);
}

export function deleteMailbox(id: number): void {
  db().prepare('DELETE FROM mailboxes WHERE id = ?').run(id);
}

/** Envois au clic de cette boîte : ils comptent dans la même journée que les envois automatiques */
const DIRECT_SENT = 'SELECT sent_at FROM sent_emails WHERE mailbox_id = ? AND outgoing_id IS NULL';

/** Heures d'envoi (faits ou programmés) d'une boîte sur un jour de Paris */
export function mailboxTimesOnDay(mailboxId: number, day: string): Date[] {
  const start = zonedTime(day, 0, SENDING_TIME_ZONE).toISOString();
  const end = zonedTime(day, 24 * 60, SENDING_TIME_ZONE).toISOString();
  const rows = db()
    .prepare(
      `SELECT COALESCE(sent_at, scheduled_for) AS at FROM outgoing_emails
       WHERE mailbox_id = ? AND (
         (status = 'sent' AND sent_at >= ? AND sent_at < ?) OR
         (status IN ('scheduled', 'sending') AND scheduled_for >= ? AND scheduled_for < ?))
       UNION ALL ${DIRECT_SENT} AND sent_at >= ? AND sent_at < ?`,
    )
    .all(mailboxId, start, end, start, end, mailboxId, start, end) as { at: string }[];
  return rows.map((row) => new Date(row.at));
}

export function sentCountOnDay(mailboxId: number, day: string): number {
  const start = zonedTime(day, 0, SENDING_TIME_ZONE).toISOString();
  const end = zonedTime(day, 24 * 60, SENDING_TIME_ZONE).toISOString();
  return (
    db()
      .prepare(
        `SELECT COUNT(*) AS n FROM (
           SELECT sent_at FROM outgoing_emails WHERE mailbox_id = ? AND status = 'sent' AND sent_at >= ? AND sent_at < ?
           UNION ALL ${DIRECT_SENT} AND sent_at >= ? AND sent_at < ?)`,
      )
      .get(mailboxId, start, end, mailboxId, start, end) as { n: number }
  ).n;
}

export function lastSentAt(mailboxId: number): Date | null {
  const row = db()
    .prepare(
      `SELECT MAX(sent_at) AS at FROM (
         SELECT sent_at FROM outgoing_emails WHERE mailbox_id = ? AND status = 'sent' UNION ALL ${DIRECT_SENT})`,
    )
    .get(mailboxId, mailboxId) as { at: string | null };
  return row.at ? new Date(row.at) : null;
}

/** Charge d'une boîte : e-mails programmés ou en cours, et séquences actives qu'elle porte */
export function mailboxLoad(mailboxId: number): number {
  return (
    db()
      .prepare(
        "SELECT COUNT(*) AS n FROM email_sequences WHERE mailbox_id = ? AND status IN ('active')",
      )
      .get(mailboxId) as { n: number }
  ).n;
}

export function mailboxCapOn(row: MailboxRow, settings: SendingSettings, day: string): number {
  return capForDay({
    dailyCap: row.daily_cap,
    rampUp: settings.rampUp,
    startDay: dayKey(new Date(row.started_at), SENDING_TIME_ZONE),
    day,
  });
}

/** L'adresse d'où cette personne écrit par défaut, si elle en a choisi une */
export function preferredMailboxId(userId: number | null): number | null {
  if (userId === null) return null;
  const row = db()
    .prepare('SELECT preferred_mailbox_id AS id FROM users WHERE id = ?')
    .get(userId) as { id: number | null } | undefined;
  return row?.id ?? null;
}

export function preferMailbox(userId: number, mailboxId: number | null): void {
  db().prepare('UPDATE users SET preferred_mailbox_id = ? WHERE id = ?').run(mailboxId, userId);
}

export function toMailboxView(
  row: MailboxRow,
  settings: SendingSettings,
  preferredId: number | null,
): MailboxView {
  const today = dayKey(new Date(), SENDING_TIME_ZONE);
  const start = zonedTime(today, 0, SENDING_TIME_ZONE).toISOString();
  const end = zonedTime(today, 24 * 60, SENDING_TIME_ZONE).toISOString();
  const scheduledToday = (
    db()
      .prepare(
        "SELECT COUNT(*) AS n FROM outgoing_emails WHERE mailbox_id = ? AND status IN ('scheduled', 'sending') AND scheduled_for >= ? AND scheduled_for < ?",
      )
      .get(row.id, start, end) as { n: number }
  ).n;
  const check = (at: string | null, ok: number | null, message: string | null) =>
    at ? { at, ok: ok === 1, message } : null;
  return {
    id: row.id,
    provider: row.provider,
    login: row.login,
    preferred: row.id === preferredId,
    address: row.address,
    displayName: row.display_name,
    dailyCap: row.daily_cap,
    active: row.active === 1,
    passwordUpdatedAt: row.password_updated_at,
    startedAt: row.started_at,
    capToday: mailboxCapOn(row, settings, today),
    sentToday: sentCountOnDay(row.id, today),
    scheduledToday,
    lastCheck: check(row.last_check_at, row.last_check_ok, row.last_check_message),
    lastPoll: check(row.last_poll_at, row.last_poll_ok, row.last_poll_message),
    createdAt: row.created_at,
  };
}

// ---- Séquences et e-mails --------------------------------------------------------------------------------------

export function getSequenceRow(id: number): SequenceRow | null {
  return (
    (db().prepare('SELECT * FROM email_sequences WHERE id = ?').get(id) as
      SequenceRow | undefined) ?? null
  );
}

/** Dernière séquence d'un prospect */
export function latestSequence(leadId: number): SequenceRow | null {
  return (
    (db()
      .prepare('SELECT * FROM email_sequences WHERE lead_id = ? ORDER BY id DESC LIMIT 1')
      .get(leadId) as SequenceRow | undefined) ?? null
  );
}

/** Séquence en attente de validation ou en cours */
export function openSequence(leadId: number): SequenceRow | null {
  return (
    (db()
      .prepare(
        "SELECT * FROM email_sequences WHERE lead_id = ? AND status IN ('pending_approval', 'active') ORDER BY id DESC LIMIT 1",
      )
      .get(leadId) as SequenceRow | undefined) ?? null
  );
}

/** Une seule séquence ouverte par prospect : un index unique refuse la deuxième */
function oneOpenSequence<T>(write: () => T): T {
  try {
    return write();
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: email_sequences/.test(error.message))
      throw new ConflictError('Ses e-mails sont déjà prêts ou en train de partir.');
    throw error;
  }
}

export function insertSequence(leadId: number, dryRun: boolean): number {
  const now = nowIso();
  const result = oneOpenSequence(() =>
    db()
      .prepare(
        "INSERT INTO email_sequences (lead_id, status, dry_run, created_at, updated_at) VALUES (?, 'pending_approval', ?, ?, ?)",
      )
      .run(leadId, dryRun ? 1 : 0, now, now),
  );
  return Number(result.lastInsertRowid);
}

/** `from` : ne change rien si la séquence n'est plus dans cet état. Renvoie false si rien n'a changé. */
export function updateSequence(
  id: number,
  fields: Partial<Omit<SequenceRow, 'id' | 'lead_id' | 'created_at' | 'updated_at'>>,
  from?: SequenceStatus,
): boolean {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  entries.push(['updated_at', nowIso()]);
  const result = oneOpenSequence(() =>
    db()
      .prepare(
        `UPDATE email_sequences SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?${from ? ' AND status = ?' : ''}`,
      )
      .run(
        ...entries.map(([, value]) => value as string | number | null),
        id,
        ...(from ? [from] : []),
      ),
  );
  return Number(result.changes) > 0;
}

export function insertOutgoing(input: {
  sequenceId: number;
  leadId: number;
  step: EmailKind;
  mailboxId: number | null;
  status: OutgoingStatus;
  to: string;
  scheduledFor: string | null;
  dryRun: boolean;
}): number {
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO outgoing_emails (sequence_id, lead_id, step, mailbox_id, status, to_address, scheduled_for, dry_run,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.sequenceId,
      input.leadId,
      input.step,
      input.mailboxId,
      input.status,
      input.to,
      input.scheduledFor,
      input.dryRun ? 1 : 0,
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function getOutgoingRow(id: number): OutgoingRow | null {
  return (
    (db().prepare('SELECT * FROM outgoing_emails WHERE id = ?').get(id) as
      OutgoingRow | undefined) ?? null
  );
}

/** `from` : ne change rien si l'e-mail n'est plus dans cet état. Renvoie false si rien n'a changé. */
export function updateOutgoing(
  id: number,
  fields: Partial<
    Omit<OutgoingRow, 'id' | 'sequence_id' | 'lead_id' | 'created_at' | 'updated_at'>
  >,
  from?: OutgoingStatus,
): boolean {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  entries.push(['updated_at', nowIso()]);
  const result = db()
    .prepare(
      `UPDATE outgoing_emails SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?${from ? ' AND status = ?' : ''}`,
    )
    .run(
      ...entries.map(([, value]) => value as string | number | null),
      id,
      ...(from ? [from] : []),
    );
  return Number(result.changes) > 0;
}

export function sequenceEmails(sequenceId: number): OutgoingRow[] {
  return db()
    .prepare('SELECT * FROM outgoing_emails WHERE sequence_id = ? ORDER BY id')
    .all(sequenceId) as unknown as OutgoingRow[];
}

/** Annule les e-mails pas encore partis d'une séquence */
export function cancelPendingEmails(sequenceId: number, reason: string): void {
  db()
    .prepare(
      "UPDATE outgoing_emails SET status = 'canceled', error = ?, updated_at = ? WHERE sequence_id = ? AND status IN ('pending_approval', 'scheduled')",
    )
    .run(reason, nowIso(), sequenceId);
}

/**
 * E-mail qui porte un de ces Message-ID, quel que soit son état : si le client le cite, il l'a reçu, même noté en échec
 * après une coupure au milieu de l'envoi. Son « stop » compte autant.
 */
export function emailByMessageIds(ids: readonly string[]): AnsweredEmail | null {
  if (ids.length === 0) return null;
  const list = ids.map(() => '?').join(', ');
  return (
    (db()
      .prepare(
        `SELECT * FROM (
           SELECT lead_id, sequence_id, dry_run, to_address, created_at FROM outgoing_emails
             WHERE lower(message_id) IN (${list})
           UNION ALL
           SELECT lead_id, NULL, 0, to_address, created_at FROM sent_emails
             WHERE lead_id IS NOT NULL AND outgoing_id IS NULL AND lower(message_id) IN (${list}))
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(...ids, ...ids) as AnsweredEmail | undefined) ?? null
  );
}

/** Dernier e-mail parti à cette adresse */
export function emailByRecipient(address: string): AnsweredEmail | null {
  const to = address.toLowerCase();
  return (
    (db()
      .prepare(
        `SELECT * FROM (
           SELECT lead_id, sequence_id, dry_run, to_address, sent_at FROM outgoing_emails
             WHERE status = 'sent' AND lower(to_address) = ?
           UNION ALL
           SELECT lead_id, NULL, 0, to_address, sent_at FROM sent_emails
             WHERE lead_id IS NOT NULL AND outgoing_id IS NULL AND sent_at IS NOT NULL
               AND instr(', ' || lower(to_address) || ',', ', ' || ? || ',') > 0)
         ORDER BY sent_at DESC LIMIT 1`,
      )
      .get(to, to) as AnsweredEmail | undefined) ?? null
  );
}

/** Boîtes d'où cette personne peut écrire à ce client : sa préférée d'abord, sinon celle du dernier e-mail, sinon la sienne */
export function mailboxesFor(
  leadId: number,
  user: { id: number; email: string } | null,
): MailboxRow[] {
  const preferred = preferredMailboxId(user?.id ?? null);
  const last = db()
    .prepare(
      'SELECT mailbox_id AS id FROM sent_emails WHERE lead_id = ? AND sent_at IS NOT NULL ORDER BY sent_at DESC LIMIT 1',
    )
    .get(leadId) as { id: number | null } | undefined;
  const rank = (row: MailboxRow) =>
    row.id === preferred
      ? 0
      : row.id === last?.id
        ? 1
        : row.address === user?.email.toLowerCase()
          ? 2
          : 3;
  return listMailboxRows()
    .filter((row) => row.active === 1)
    .sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}

/** Au moins un e-mail vraiment parti (hors essai) pour ce prospect */
export function hasRealSends(leadId: number): boolean {
  return !!db()
    .prepare(
      "SELECT 1 FROM outgoing_emails WHERE lead_id = ? AND status = 'sent' AND dry_run = 0 LIMIT 1",
    )
    .get(leadId);
}

const OUTGOING_VIEW_SELECT = `SELECT outgoing_emails.*, mailboxes.address AS mailbox_address,
    COALESCE(leads.name, leads.website, leads.email, 'Client ' || leads.id) AS lead_name,
    texts.subject AS current_subject
  FROM outgoing_emails
  JOIN live_leads AS leads ON leads.id = outgoing_emails.lead_id
  LEFT JOIN mailboxes ON mailboxes.id = outgoing_emails.mailbox_id
  LEFT JOIN texts ON texts.lead_id = outgoing_emails.lead_id AND texts.kind = outgoing_emails.step`;

type OutgoingViewRow = OutgoingRow & {
  mailbox_address: string | null;
  lead_name: string;
  current_subject: string | null;
};

function toOutgoingView(row: OutgoingViewRow): OutgoingEmailView {
  return {
    id: row.id,
    sequenceId: row.sequence_id,
    leadId: row.lead_id,
    leadName: row.lead_name,
    step: row.step,
    status: row.status,
    mailbox:
      row.mailbox_id !== null && row.mailbox_address
        ? { id: row.mailbox_id, address: row.mailbox_address }
        : null,
    to: row.to_address,
    subject: row.subject ?? row.current_subject ?? '',
    scheduledFor: row.scheduled_for,
    sentAt: row.sent_at,
    dryRun: row.dry_run === 1,
    error: row.error,
    createdAt: row.created_at,
  };
}

export function outgoingViews(
  where: string,
  params: (string | number)[],
  order: string,
  limit = 500,
): OutgoingEmailView[] {
  return (
    db()
      .prepare(`${OUTGOING_VIEW_SELECT} WHERE ${where} ORDER BY ${order} LIMIT ${limit}`)
      .all(...params) as unknown as OutgoingViewRow[]
  ).map(toOutgoingView);
}

export function sequenceView(row: SequenceRow): AutoSequenceView {
  const emails = outgoingViews('outgoing_emails.sequence_id = ?', [row.id], 'outgoing_emails.id');
  const mailbox = row.mailbox_id !== null ? getMailboxRow(row.mailbox_id) : null;
  const next = emails.find((email) => email.status === 'scheduled' && email.scheduledFor);
  return {
    id: row.id,
    status: row.status,
    dryRun: row.dry_run === 1,
    trackOpens: row.track_opens === 1,
    mailbox: mailbox ? { id: mailbox.id, address: mailbox.address } : null,
    approvedAt: row.approved_at,
    startedAt: row.started_at,
    stoppedAt: row.stopped_at,
    stopReason: row.stop_reason,
    finishedAt: row.finished_at,
    next: next ? { step: next.step, scheduledFor: next.scheduledFor! } : null,
    emails,
  };
}

// ---- Messages reçus --------------------------------------------------------------------------------------------

export function inboundSeen(mailboxId: number, uidValidity: string, uid: number): boolean {
  return !!db()
    .prepare(
      'SELECT 1 FROM inbound_emails WHERE mailbox_id = ? AND uid_validity = ? AND uid = ? LIMIT 1',
    )
    .get(mailboxId, uidValidity, uid);
}

/** Un alias et sa boîte, ajoutés tous les deux, relèvent le même courrier : il ne compte qu'une fois */
export function readInAnotherMailbox(mailboxId: number, messageId: string | null): boolean {
  return (
    !!messageId &&
    !!db()
      .prepare('SELECT 1 FROM inbound_emails WHERE message_id = ? AND mailbox_id <> ? LIMIT 1')
      .get(messageId, mailboxId)
  );
}

export function insertInbound(input: {
  mailboxId: number;
  uid: number;
  uidValidity: string;
  messageId: string | null;
  kind: string;
  from: string | null;
  subject: string | null;
  excerpt: string | null;
  leadId: number | null;
  sequenceId: number | null;
  receivedAt: string | null;
}): void {
  db()
    .prepare(
      `INSERT INTO inbound_emails (mailbox_id, uid, uid_validity, message_id, kind, from_address, subject, excerpt,
         lead_id, sequence_id, received_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (mailbox_id, uid_validity, uid) DO NOTHING`,
    )
    .run(
      input.mailboxId,
      input.uid,
      input.uidValidity,
      input.messageId,
      input.kind,
      input.from,
      input.subject,
      input.excerpt,
      input.leadId,
      input.sequenceId,
      input.receivedAt,
      nowIso(),
    );
}
