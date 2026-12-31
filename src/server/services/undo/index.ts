/**
 * Annuler une issue notée ou un changement d'étape.
 *
 * Avant l'action, on photographie ce qu'elle peut changer : statut et date de rappel du prospect, séquence d'e-mails
 * ouverte et ses e-mails en attente, dernière ligne de la liste « ne plus contacter ». Après, on note ce qu'elle a
 * ajouté : appels, notes, lignes de la liste. Annuler supprime ces ajouts, prévient les modules si c'était un refus, et remet le reste comme avant.
 *
 * On n'annule que la dernière action encore active d'un prospect, et seulement s'il n'a pas changé de statut depuis :
 * sinon on écraserait un changement fait après coup.
 */
import type { OutgoingStatus, SequenceStatus, StopReason } from '../../../shared/outbox.js';
import { removeDnc } from '../../db/dnc.js';
import { db, nowIso, transaction } from '../../db/index.js';
import { addEvent, getLeadRow, NotFoundError, updateLead } from '../../db/leads.js';
import { defaultStatus, isStatusKey } from '../../db/statuses.js';
import { emitModuleEvent } from '../../modules/queue.js';
import { currentUserId } from '../accounts/context.js';
import { ConflictError } from '../../lib/errors.js';
import { getSequenceRow, openSequence, updateSequence } from '../outbox/store.js';

interface EmailSnapshot {
  id: number;
  status: OutgoingStatus;
  error: string | null;
}

interface Snapshot {
  /** Clés de statut */
  before: {
    status: string;
    /** Absent des annulations gardées avant les statuts multiples */
    alsoStatuses?: string | null;
    awaitingSince?: string | null;
    nextActionAt: string | null;
    emailDueAt?: string | null;
  };
  afterStatus: string;
  callIds: number[];
  eventIds?: number[];
  /** C'était un refus (avant : ce que les modules en gardaient) */
  refused?: unknown;
  dncIds: number[];
  /** Séquence ouverte avant l'action, avec ses e-mails en attente (l'action a pu l'arrêter) */
  sequence: {
    id: number;
    status: SequenceStatus;
    stoppedAt: string | null;
    stopReason: StopReason | null;
    emails: EmailSnapshot[];
  } | null;
}

/** Ce que l'action a ajouté et qu'Annuler supprimera */
export interface UndoableResult {
  callIds?: number[];
  eventIds?: number[];
  /** C'est un refus : l'annuler le dit aux modules */
  refused?: boolean;
}

interface UndoRow {
  id: number;
  lead_id: number;
  label: string;
  snapshot_json: string;
  undone_at: string | null;
}

function maxDncId(): number {
  const row = db().prepare('SELECT COALESCE(MAX(id), 0) AS id FROM do_not_contact').get() as {
    id: number;
  };
  return row.id;
}

/** Exécute l'action et garde de quoi l'annuler ; renvoie l'identifiant à passer à `undoAction` */
export function withUndo(leadId: number, label: string, action: () => UndoableResult): number {
  return transaction(() => {
    const lead = getLeadRow(leadId);
    const open = openSequence(leadId);
    const sequence = open
      ? {
          id: open.id,
          status: open.status,
          stoppedAt: open.stopped_at,
          stopReason: open.stop_reason,
          emails: db()
            .prepare(
              "SELECT id, status, error FROM outgoing_emails WHERE sequence_id = ? AND status IN ('pending_approval', 'scheduled')",
            )
            .all(open.id) as unknown as EmailSnapshot[],
        }
      : null;
    const dncBefore = maxDncId();

    const result = action();

    const dncIds = (
      db().prepare('SELECT id FROM do_not_contact WHERE id > ?').all(dncBefore) as { id: number }[]
    ).map((row) => row.id);
    const snapshot: Snapshot = {
      before: {
        status: lead.status,
        alsoStatuses: lead.also_statuses,
        awaitingSince: lead.awaiting_since,
        nextActionAt: lead.next_action_at,
        emailDueAt: lead.email_due_at,
      },
      afterStatus: getLeadRow(leadId).status,
      callIds: result.callIds ?? [],
      eventIds: result.eventIds ?? [],
      refused: result.refused,
      dncIds,
      sequence,
    };
    const inserted = db()
      .prepare(
        'INSERT INTO lead_undo (lead_id, user_id, label, snapshot_json, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(leadId, currentUserId(), label, JSON.stringify(snapshot), nowIso());
    return Number(inserted.lastInsertRowid);
  });
}

/** Remet le prospect comme avant l'action `undoId` */
export function undoAction(leadId: number, undoId: number): void {
  const row = db().prepare('SELECT * FROM lead_undo WHERE id = ?').get(undoId) as
    UndoRow | undefined;
  if (!row || row.lead_id !== leadId) throw new NotFoundError('Action introuvable');
  if (row.undone_at) throw new ConflictError('C’est déjà annulé.');
  const later = db()
    .prepare('SELECT id FROM lead_undo WHERE lead_id = ? AND id > ? AND undone_at IS NULL LIMIT 1')
    .get(leadId, undoId);
  if (later)
    throw new ConflictError('Tu as noté autre chose depuis pour ce client : annule-le d’abord.');
  const snapshot = JSON.parse(row.snapshot_json) as Snapshot;
  const lead = getLeadRow(leadId);
  if (lead.status !== snapshot.afterStatus)
    throw new ConflictError('Ce client a changé d’étape depuis : change-la à la main.');

  transaction(() => {
    for (const id of snapshot.callIds) db().prepare('DELETE FROM call_logs WHERE id = ?').run(id);
    if (snapshot.refused)
      emitModuleEvent('lead.unrefused', leadId, {
        callId: snapshot.callIds[0] ?? null,
        eventId: snapshot.eventIds?.[0] ?? null,
      });
    for (const id of snapshot.eventIds ?? [])
      db()
        .prepare("DELETE FROM lead_events WHERE id = ? AND lead_id = ? AND kind = 'status_note'")
        .run(id, leadId);
    for (const id of snapshot.dncIds) removeDnc(id);

    // Séquence arrêtée par l'action : elle reprend, avec les e-mails qu'elle avait annulés
    const sequence = snapshot.sequence;
    const current = sequence ? getSequenceRow(sequence.id) : null;
    if (sequence && current && current.status !== sequence.status && current.stopped_at) {
      updateSequence(sequence.id, {
        status: sequence.status,
        stopped_at: sequence.stoppedAt,
        stop_reason: sequence.stopReason,
      });
      const restore = db().prepare(
        "UPDATE outgoing_emails SET status = ?, error = ?, updated_at = ? WHERE id = ? AND status = 'canceled'",
      );
      for (const email of sequence.emails)
        restore.run(email.status, email.error, nowIso(), email.id);
    }

    updateLead(leadId, {
      // Statut supprimé depuis par l'admin : celui des nouveaux prospects
      status: isStatusKey(snapshot.before.status) ? snapshot.before.status : defaultStatus(),
      ...('alsoStatuses' in snapshot.before
        ? {
            also_statuses: snapshot.before.alsoStatuses ?? '[]',
            awaiting_since: snapshot.before.awaitingSince ?? null,
          }
        : {}),
      next_action_at: snapshot.before.nextActionAt,
      email_due_at: snapshot.before.emailDueAt,
    });
    db().prepare('UPDATE lead_undo SET undone_at = ? WHERE id = ?').run(nowIso(), undoId);
    addEvent(leadId, 'action_undone', row.label);
  });
}
