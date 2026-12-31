/**
 * Séquences envoyées par l'outil : mise dans la file « À envoyer », validation (boîte choisie par rotation,
 * premier créneau), arrêt, nouvel essai, et effets des messages reçus (réponse, « stop », rebond).
 */
import { currentUser, currentUserId } from '../accounts/context.js';
import { followUpOffsets } from '../../../shared/follow-up.js';
import {
  SENDING_TIME_ZONE,
  STOP_REASON_LABELS,
  type OutboxReport,
  type SendingSettings,
  type StopReason,
} from '../../../shared/outbox.js';
import {
  EMAIL_KINDS,
  TEXT_KIND_LABELS,
  type EmailKind,
  type LeadStatus,
} from '../../../shared/types.js';
import { addDnc, blockingReasons, DoNotContactError } from '../../db/dnc.js';
import { db, nowIso, transaction } from '../../db/index.js';
import { roleOf, statusFor, statusLabel } from '../../db/statuses.js';
import {
  addEvent,
  doNotContactLead,
  getCalls,
  getLeadRow,
  isLiveLead,
  getTexts,
  leadFollowUp,
  leadIdentifiers,
  NotFoundError,
  updateLead,
  type LeadRow,
} from '../../db/leads.js';
import { ConflictError } from '../../lib/errors.js';
import { emitModuleEvent } from '../../modules/queue.js';
import { isWonByModule } from '../../modules/registry.js';
import { EmailNotReadyError, emailToWrite, resolvedEmail } from '../senders/compose.js';
import { currentSettings } from '../settings/index.js';
import { addDays, dayKey, parseTime, pickMailbox, planSendTime, zonedTime } from './schedule.js';
import { sendingSettings } from './settings.js';
import {
  cancelPendingEmails,
  getMailboxRow,
  getOutgoingRow,
  getSequenceRow,
  insertOutgoing,
  insertSequence,
  listMailboxRows,
  mailboxCapOn,
  mailboxesFor,
  mailboxLoad,
  mailboxTimesOnDay,
  openSequence,
  preferredMailboxId,
  sequenceEmails,
  updateOutgoing,
  updateSequence,
  type AnsweredEmail,
  type MailboxRow,
  type OutgoingRow,
  type SequenceRow,
} from './store.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Comportements de statut où l'on n'écrit plus au prospect (via roleOf) */
export const CLOSED_FOR_SENDING: LeadStatus[] = ['converti', 'pas_interesse', 'ne_plus_contacter'];

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Refus attendus d'un prospect (listés dans le rapport) ; toute autre erreur remonte */
function isExpected(error: unknown): boolean {
  return (
    error instanceof ConflictError ||
    error instanceof EmailNotReadyError ||
    error instanceof DoNotContactError ||
    error instanceof NotFoundError
  );
}

/** Pourquoi la séquence ne peut pas (ou plus) partir pour ce prospect ; null si tout va bien */
export function sendingBlocker(row: LeadRow): { reason: StopReason; message: string } | null {
  const role = roleOf(row.status);
  if ((CLOSED_FOR_SENDING as readonly string[]).includes(role))
    return {
      reason: role === 'ne_plus_contacter' ? 'do_not_contact' : 'lead_closed',
      message: `Il est à l’étape « ${statusLabel(row.status)} ».`,
    };
  if (isWonByModule(row.id)) return { reason: 'lead_closed', message: 'C’est déjà un client.' };
  const blocked = blockingReasons(leadIdentifiers(row));
  if (blocked.length > 0)
    return {
      reason: 'do_not_contact',
      message: `Dans « Ne plus contacter » : ${blocked.join(', ')}.`,
    };
  return null;
}

/** Créneau d'une boîte à partir de `earliest`, avec les réglages en vigueur */
export function planForMailbox(
  mailbox: MailboxRow,
  settings: SendingSettings,
  earliest: Date,
  random: () => number = Math.random,
): Date | null {
  return planSendTime({
    earliest,
    timeZone: SENDING_TIME_ZONE,
    windowStart: parseTime(settings.windowStart)!,
    windowEnd: parseTime(settings.windowEnd)!,
    minGapMs: settings.minGapMinutes * 60_000,
    capFor: (day) => mailboxCapOn(mailbox, settings, day),
    taken: (day) => mailboxTimesOnDay(mailbox.id, day),
    random,
  });
}

// ---- Mise dans la file -----------------------------------------------------------------------------------------

/** Tout ce qui empêche la mise en file et se lit en base, sans attente ; lève la raison */
function assertQueueable(leadId: number): LeadRow {
  const row = getLeadRow(leadId);
  const blocker = sendingBlocker(row);
  if (blocker) throw new ConflictError(blocker.message);
  if (openSequence(leadId))
    throw new ConflictError('Ses e-mails sont déjà prêts ou en train de partir.');
  const texts = getTexts(leadId);
  if (texts.find((text) => text.kind === 'email_after_call')?.sentAt)
    throw new ConflictError(
      'Le premier e-mail est déjà parti à la main. Envoie les suivants toi-même, depuis sa conversation.',
    );
  const missing = EMAIL_KINDS.filter((kind) => !texts.some((text) => text.kind === kind));
  if (missing.length > 0)
    throw new EmailNotReadyError(
      `Choisis d’abord une version de : ${missing.map((kind) => TEXT_KIND_LABELS[kind]).join(', ')}.`,
    );
  if (
    row.journey === 'form_first' &&
    !texts.find((text) => text.kind === 'email_after_call')?.sentAt
  )
    throw new ConflictError(
      'Le premier message se colle dans le formulaire de son site. Les suivants s’envoient à la main, depuis sa conversation.',
    );
  if (row.journey === 'call_first') {
    const positiveCall = getCalls(leadId).some((call) => call.outcome === 'interesse');
    if (!positiveCall && roleOf(row.status) !== 'interesse')
      throw new ConflictError(
        'Les e-mails partent après un appel positif. Appelle-le, ou dis où vous en êtes dans le menu des messages : « M’a demandé un e-mail » ou « Jamais eu au téléphone ».',
      );
  }
  return row;
}

async function enqueueOne(leadId: number, settings: SendingSettings): Promise<void> {
  assertQueueable(leadId);
  // Tout ce qui empêcherait l'envoi (lien de reprise, adresse…) est signalé dès maintenant
  for (const kind of EMAIL_KINDS) await resolvedEmail(leadId, kind);
  transaction(() => {
    // Pendant l'attente : mis en file par quelqu'un d'autre, clos, « Ne plus contacter »…
    const to = emailToWrite(assertQueueable(leadId));
    if (!to) throw new EmailNotReadyError('Je n’ai pas son adresse e-mail : ajoute-la à sa fiche.');
    const sequenceId = insertSequence(leadId, settings.dryRun);
    insertOutgoing({
      sequenceId,
      leadId,
      step: 'email_after_call',
      mailboxId: null,
      status: 'pending_approval',
      to,
      scheduledFor: null,
      dryRun: settings.dryRun,
    });
    addEvent(leadId, 'sequence_queued', `Quatre e-mails à ${to}, en attente de validation`);
  });
}

export async function enqueueLeads(leadIds: readonly number[]): Promise<OutboxReport> {
  const settings = sendingSettings();
  const report: OutboxReport = { done: [], skipped: [] };
  for (const id of leadIds) {
    try {
      await enqueueOne(id, settings);
      report.done.push(id);
    } catch (error) {
      if (!isExpected(error)) throw error;
      report.skipped.push({ id, reason: errorText(error) });
    }
  }
  return report;
}

// ---- Validation ------------------------------------------------------------------------------------------------

function activeMailboxes(): MailboxRow[] {
  return listMailboxRows().filter((mailbox) => mailbox.active === 1);
}

/** L'e-mail attend toujours l'accord et son prospect peut toujours le recevoir ; sinon lève la raison */
function awaitingApproval(outgoingId: number): { email: OutgoingRow; sequence: SequenceRow } {
  const email = getOutgoingRow(outgoingId);
  if (!email || email.status !== 'pending_approval')
    throw new ConflictError('Cet e-mail n’attend plus de validation.');
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence || sequence.status !== 'pending_approval')
    throw new ConflictError('Ces e-mails n’attendent plus ton accord.');
  const blocker = sendingBlocker(getLeadRow(email.lead_id));
  if (blocker) throw new ConflictError(blocker.message);
  return { email, sequence };
}

const approvalText = (settings: SendingSettings, mailbox: MailboxRow, at: Date): string =>
  `${settings.dryRun ? 'Mode essai · ' : ''}Depuis ${mailbox.address}, premier envoi prévu le ${at.toLocaleString('fr-FR', { timeZone: SENDING_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' })}`;

async function approveOne(outgoingId: number, settings: SendingSettings): Promise<void> {
  const resolved = await resolvedEmail(
    awaitingApproval(outgoingId).email.lead_id,
    'email_after_call',
  );
  // Pendant l'attente, les envois ont pu être arrêtés ou validés ailleurs
  const { email, sequence } = awaitingApproval(outgoingId);
  const mailboxes = activeMailboxes();
  if (mailboxes.length === 0)
    throw new ConflictError(
      'Aucune boîte d’envoi allumée : ajoute-en une dans Réglages, « Boîtes d’envoi ».',
    );
  // L'adresse par défaut de celui qui valide ; sans choix, elles se partagent le travail
  const preferred = preferredMailboxId(currentUserId());
  const mailbox =
    mailboxes.find(({ id }) => id === preferred) ??
    pickMailbox(mailboxes.map((row) => ({ ...row, load: mailboxLoad(row.id) })));
  const at = mailbox ? planForMailbox(mailbox, settings, new Date()) : null;
  if (!mailbox || !at)
    throw new ConflictError(
      'Aucun créneau d’envoi dans les 30 prochains jours : vérifie la fenêtre d’envoi et les plafonds.',
    );
  const now = nowIso();
  transaction(() => {
    const approved = updateSequence(
      sequence.id,
      {
        status: 'active',
        mailbox_id: mailbox.id,
        approved_at: now,
        approved_by_user_id: currentUserId(),
        dry_run: settings.dryRun ? 1 : 0,
      },
      'pending_approval',
    );
    if (!approved) throw new ConflictError('Ces e-mails n’attendent plus ton accord.');
    const scheduled = updateOutgoing(
      email.id,
      {
        status: 'scheduled',
        mailbox_id: mailbox.id,
        scheduled_for: at.toISOString(),
        to_address: resolved.to,
        dry_run: settings.dryRun ? 1 : 0,
        error: null,
      },
      'pending_approval',
    );
    if (!scheduled) throw new ConflictError('Cet e-mail n’attend plus de validation.');
  });
  addEvent(email.lead_id, 'sequence_approved', approvalText(settings, mailbox, at));
}

export async function approveEmails(ids: readonly number[]): Promise<OutboxReport> {
  const settings = sendingSettings();
  const report: OutboxReport = { done: [], skipped: [] };
  for (const id of ids) {
    try {
      await approveOne(id, settings);
      report.done.push(id);
    } catch (error) {
      if (!isExpected(error)) throw error;
      report.skipped.push({ id, reason: errorText(error) });
    }
  }
  return report;
}

// ---- Relances d'un client à qui l'on a déjà écrit ---------------------------------------------------------------

/**
 * Le premier e-mail est parti (à la main, ou avant un arrêt) : Décroche prend la suite. Rien ne démarre sans ce choix,
 * fait client par client.
 */
export async function startFollowUps(leadId: number): Promise<void> {
  const settings = sendingSettings();
  const check = () => {
    const row = getLeadRow(leadId);
    const blocker = sendingBlocker(row);
    if (blocker) throw new ConflictError(blocker.message);
    if (openSequence(leadId))
      throw new ConflictError('Ses e-mails sont déjà prêts ou en train de partir.');
    if (row.reply_at) throw new ConflictError('Il t’a répondu : réponds-lui avant de le relancer.');
    const { stage, next, steps } = leadFollowUp(row);
    if (stage !== 'active' || !next)
      throw new ConflictError('Il n’y a pas de relance à envoyer à ce client.');
    const index = EMAIL_KINDS.indexOf(next.kind);
    const last = steps[index - 1]!;
    return { row, last: { step: last.kind, sentAt: last.sentAt! }, left: EMAIL_KINDS.slice(index) };
  };
  // Un texte manquant ou un lien expiré se signale maintenant, pas le jour de la relance
  for (const kind of check().left) await resolvedEmail(leadId, kind);
  const { row, last } = check();
  const to = emailToWrite(row);
  if (!to) throw new EmailNotReadyError('Je n’ai pas son adresse e-mail : ajoute-la à sa fiche.');
  // Son adresse par défaut, sinon la boîte du dernier e-mail
  const mailbox = mailboxesFor(leadId, currentUser())[0];
  if (!mailbox)
    throw new ConflictError(
      'Aucune boîte d’envoi allumée : ajoute-en une dans Réglages, « Boîtes d’envoi ».',
    );
  transaction(() => {
    const id = insertSequence(leadId, settings.dryRun);
    const now = nowIso();
    updateSequence(id, {
      status: 'active',
      mailbox_id: mailbox.id,
      approved_at: now,
      approved_by_user_id: currentUserId(),
    });
    const at = scheduleNextStep(getSequenceRow(id)!, {
      step: last.step,
      sent_at: last.sentAt,
      mailbox_id: mailbox.id,
      to_address: to,
    });
    if (!at)
      throw new ConflictError(
        'Aucun créneau d’envoi dans les 30 prochains jours : vérifie la fenêtre d’envoi et les plafonds.',
      );
    addEvent(leadId, 'sequence_approved', approvalText(settings, mailbox, at));
  });
}

// ---- Arrêt, annulation, nouvel essai ---------------------------------------------------------------------------

/** Arrête une séquence (en attente ou en cours) : les e-mails pas encore partis sont annulés */
export function stopSequence({ id }: SequenceRow, reason: StopReason, detail?: string): void {
  // Relue : la ligne reçue date peut-être d'avant une attente
  const sequence = getSequenceRow(id);
  if (!sequence || (sequence.status !== 'pending_approval' && sequence.status !== 'active')) return;
  const label = STOP_REASON_LABELS[reason];
  transaction(() => {
    cancelPendingEmails(sequence.id, label);
    updateSequence(sequence.id, {
      status: sequence.status === 'pending_approval' ? 'canceled' : 'stopped',
      stopped_at: nowIso(),
      stop_reason: reason,
    });
  });
  addEvent(sequence.lead_id, 'sequence_stopped', detail ? `${label} · ${detail}` : label);
}

export function stopSequenceById(id: number, reason: StopReason = 'manual'): SequenceRow {
  const sequence = getSequenceRow(id);
  if (!sequence) throw new NotFoundError('Envois introuvables');
  stopSequence(sequence, reason);
  return getSequenceRow(id)!;
}

/** Arrête la séquence ouverte d'un prospect, s'il en a une (statut clos, « ne plus contacter »…) */
export function stopOpenSequence(leadId: number, reason: StopReason, detail?: string): void {
  const sequence = openSequence(leadId);
  if (sequence) stopSequence(sequence, reason, detail);
}

/** Annule un e-mail en attente de validation (et sa séquence) */
export function cancelEmail(id: number): void {
  const email = getOutgoingRow(id);
  if (!email) throw new NotFoundError('E-mail introuvable');
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence) throw new NotFoundError('Envois introuvables');
  if (email.status !== 'pending_approval' && email.status !== 'scheduled')
    throw new ConflictError('Cet e-mail est déjà parti ou arrêté.');
  stopSequence(sequence, 'manual');
}

/** Nouvel essai d'un e-mail en échec : la séquence reprend, l'e-mail est reprogrammé au prochain créneau */
export function retryEmail(id: number): void {
  const email = getOutgoingRow(id);
  if (!email || email.status !== 'failed')
    throw new ConflictError('Cet e-mail n’est pas en échec.');
  const sequence = getSequenceRow(email.sequence_id);
  if (!sequence) throw new NotFoundError('Envois introuvables');
  if (sequence.status !== 'stopped' || sequence.stop_reason !== 'failed')
    throw new ConflictError(
      'Les envois se sont arrêtés pour une autre raison : ils ne reprennent pas.',
    );
  // Remis en file depuis : reprendre l'ancienne série lui écrirait deux fois
  if (openSequence(email.lead_id))
    throw new ConflictError('Ses e-mails sont déjà prêts ou en train de partir.');
  const blocker = sendingBlocker(getLeadRow(email.lead_id));
  if (blocker) throw new ConflictError(blocker.message);
  const mailbox = email.mailbox_id !== null ? getMailboxRow(email.mailbox_id) : null;
  if (!mailbox) throw new ConflictError('La boîte qui envoyait ces e-mails a été supprimée.');
  const at = planForMailbox(mailbox, sendingSettings(), new Date());
  if (!at) throw new ConflictError('Aucun créneau d’envoi dans les 30 prochains jours.');
  transaction(() => {
    updateSequence(sequence.id, { status: 'active', stopped_at: null, stop_reason: null });
    updateOutgoing(email.id, { status: 'scheduled', scheduled_for: at.toISOString(), error: null });
  });
}

// ---- Après un envoi --------------------------------------------------------------------------------------------

/** Programme l'étape suivante après un envoi, ou l'attente de réponse après le dernier message. Renvoie sa date. */
export function scheduleNextStep(
  sequence: SequenceRow,
  sent: Pick<OutgoingRow, 'step' | 'sent_at' | 'mailbox_id' | 'to_address'>,
): Date | null {
  // Arrêtée pendant que l'e-mail partait : rien ne suit
  if (sequence.status !== 'active') return null;
  const index = EMAIL_KINDS.indexOf(sent.step);
  const settings = sendingSettings();
  const next: EmailKind | undefined = EMAIL_KINDS[index + 1];
  if (!next) {
    updateSequence(sequence.id, {
      finish_after: new Date(Date.now() + settings.replyWaitDays * DAY_MS).toISOString(),
    });
    return null;
  }
  const first = sequenceEmails(sequence.id).find((email) => email.step === 'email_after_call');
  const offsets = followUpOffsets(currentSettings());
  // Jour de la relance, compté depuis le premier e-mail ; s'il est parti avant cette suite, depuis le dernier : allumées
  // tard, les relances en retard ne partent pas toutes le même jour
  const from = new Date(first?.sent_at ?? sent.sent_at ?? Date.now());
  const day = addDays(
    dayKey(from, SENDING_TIME_ZONE),
    first ? offsets[next] : offsets[next] - offsets[sent.step],
  );
  const earliest = new Date(Math.max(zonedTime(day, 0, SENDING_TIME_ZONE).getTime(), Date.now()));
  const mailbox = sent.mailbox_id !== null ? getMailboxRow(sent.mailbox_id) : null;
  if (!mailbox) {
    stopSequence(sequence, 'mailbox_removed');
    return null;
  }
  const at = planForMailbox(mailbox, settings, earliest);
  insertOutgoing({
    sequenceId: sequence.id,
    leadId: sequence.lead_id,
    step: next,
    mailboxId: mailbox.id,
    status: at ? 'scheduled' : 'failed',
    to: sent.to_address,
    scheduledFor: at?.toISOString() ?? null,
    dryRun: sequence.dry_run === 1,
  });
  if (!at) {
    updateSequence(sequence.id, { status: 'stopped', stopped_at: nowIso(), stop_reason: 'failed' });
    addEvent(sequence.lead_id, 'email_failed', 'Aucun créneau d’envoi pour la relance suivante');
  }
  return at;
}

/**
 * Séquences dont le délai de réponse est passé : terminées. Parcours « e-mail d'abord » sans réponse : le prospect
 * passe dans les appels (sauf en mode essai, qui ne change jamais le statut).
 */
export function finishWaitingSequences(now = new Date()): void {
  const rows = db()
    .prepare(
      "SELECT * FROM email_sequences WHERE status = 'active' AND finish_after IS NOT NULL AND finish_after <= ?",
    )
    .all(now.toISOString()) as unknown as SequenceRow[];
  for (const sequence of rows) transaction(() => finishSequence(sequence, now));
}

function finishSequence(sequence: SequenceRow, now: Date): void {
  updateSequence(sequence.id, { status: 'finished', finished_at: now.toISOString() });
  let lead: LeadRow;
  try {
    lead = getLeadRow(sequence.lead_id);
  } catch {
    return;
  }
  const toCall =
    sequence.dry_run === 0 &&
    lead.journey === 'email_first' &&
    !lead.reply_at &&
    !(CLOSED_FOR_SENDING as readonly string[]).includes(roleOf(lead.status)) &&
    !isWonByModule(lead.id);
  addEvent(
    lead.id,
    'sequence_finished',
    toCall ? 'Aucune réponse : à appeler' : 'Les quatre e-mails sont partis, sans réponse',
  );
  if (toCall)
    updateLead(lead.id, { status: statusFor('a_appeler'), next_action_at: now.toISOString() });
}

// ---- Messages reçus --------------------------------------------------------------------------------------------

/** Réponse du prospect : séquence arrêtée, réponse à traiter dans « À appeler aujourd'hui » */
export function onReply(email: AnsweredEmail, excerpt: string): void {
  const sequence = email.sequence_id !== null ? getSequenceRow(email.sequence_id) : null;
  if (sequence) stopSequence(sequence, 'replied');
  addEvent(email.lead_id, 'email_reply', excerpt || null);
  emitModuleEvent('email.replied', email.lead_id, {});
  updateLead(email.lead_id, {
    reply_at: nowIso(),
    reply_excerpt: excerpt || null,
    next_action_at: nowIso(),
  });
}

/** « stop » ou désinscription : « Ne plus contacter » et séquence arrêtée */
export function onUnsubscribe(email: AnsweredEmail, excerpt: string): void {
  const sequence = email.sequence_id !== null ? getSequenceRow(email.sequence_id) : null;
  if (sequence) stopSequence(sequence, 'unsubscribed');
  addEvent(email.lead_id, 'email_unsubscribe', excerpt || null);
  doNotContactLead(email.lead_id, 'A répondu « stop » à un e-mail');
}

/** Rebond : l'adresse va dans « Ne plus contacter » (adresse invalide), la séquence s'arrête */
export function onBounce(email: AnsweredEmail, address: string): void {
  addDnc('email', address.toLowerCase(), 'Adresse invalide (e-mail revenu)');
  const sequence = email.sequence_id !== null ? getSequenceRow(email.sequence_id) : null;
  if (sequence) stopSequence(sequence, 'bounced', address);
  addEvent(email.lead_id, 'email_bounced', address);
  if (!isLiveLead(email.lead_id)) return;
  const lead = getLeadRow(email.lead_id);
  // L'e-mail ne passe pas : les parcours par e-mail basculent sur l'appel
  if (
    email.dry_run === 0 &&
    (lead.journey === 'email_first' || lead.journey === 'email_requested') &&
    !(CLOSED_FOR_SENDING as readonly string[]).includes(roleOf(lead.status)) &&
    !isWonByModule(lead.id)
  )
    updateLead(lead.id, { status: statusFor('a_appeler'), next_action_at: nowIso() });
}

export function onAutoReply(email: AnsweredEmail, excerpt: string): void {
  addEvent(email.lead_id, 'email_auto_reply', excerpt || null);
}

/** Réponse traitée : elle quitte « À appeler aujourd'hui » */
export function markReplyHandled(leadId: number): void {
  const lead = getLeadRow(leadId);
  if (!lead.reply_at) return;
  updateLead(leadId, { reply_at: null });
  addEvent(leadId, 'reply_handled');
}
