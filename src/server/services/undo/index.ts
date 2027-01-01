/**
 * Undo a recorded outcome or a stage change.
 *
 * Before the action, we take a snapshot of what it may change: the lead's status and callback date, the open email
 * sequence and its pending emails, the last line of the “do not contact” list. Afterwards, we record what it added:
 * calls, notes, list entries. Undoing deletes these additions, notifies the modules if it was a refusal, and restores
 * the rest as before.
 *
 * Only the last still-active action of a lead can be undone, and only if their status hasn't changed since: otherwise
 * we would overwrite a change made afterwards.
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
  /** Status keys */
  before: {
    status: string;
    /** Missing from undo entries kept from before multiple statuses */
    alsoStatuses?: string | null;
    awaitingSince?: string | null;
    nextActionAt: string | null;
    emailDueAt?: string | null;
  };
  afterStatus: string;
  callIds: number[];
  eventIds?: number[];
  /** It was a refusal (before: what the modules kept of it) */
  refused?: unknown;
  dncIds: number[];
  /** Sequence open before the action, with its pending emails (the action may have stopped it) */
  sequence: {
    id: number;
    status: SequenceStatus;
    stoppedAt: string | null;
    stopReason: StopReason | null;
    emails: EmailSnapshot[];
  } | null;
}

/** What the action added and Undo will delete */
export interface UndoableResult {
  callIds?: number[];
  eventIds?: number[];
  /** It's a refusal: undoing it tells the modules */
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

/** Runs the action and keeps what is needed to undo it; returns the id to pass to `undoAction` */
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

/** Restores the lead to how they were before action `undoId` */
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

    // Sequence stopped by the action: it resumes, with the emails it had cancelled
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
      // Status deleted by the admin since: the one for new leads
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
