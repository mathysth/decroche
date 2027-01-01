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
import { and, eq, gt, inArray, isNull, max } from 'drizzle-orm';

import type { OutgoingStatus, SequenceStatus, StopReason } from '../../../shared/outbox.js';
import { removeDnc } from '../../db/dnc.js';
import { db, nowIso, transaction } from '../../db/index.js';
import { addEvent, getLeadRow, NotFoundError, updateLead } from '../../db/leads.js';
import {
  callLogs,
  doNotContact,
  leadEvents,
  leadUndo,
  outgoingEmails,
} from '../../db/schema/index.js';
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

function maxDncId(): number {
  const row = db()
    .select({ id: max(doNotContact.id) })
    .from(doNotContact)
    .get();
  return row?.id ?? 0;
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
            .select({
              id: outgoingEmails.id,
              status: outgoingEmails.status,
              error: outgoingEmails.error,
            })
            .from(outgoingEmails)
            .where(
              and(
                eq(outgoingEmails.sequence_id, open.id),
                inArray(outgoingEmails.status, ['pending_approval', 'scheduled']),
              ),
            )
            .all(),
        }
      : null;
    const dncBefore = maxDncId();

    const result = action();

    const dncIds = db()
      .select({ id: doNotContact.id })
      .from(doNotContact)
      .where(gt(doNotContact.id, dncBefore))
      .all()
      .map((row) => row.id);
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
    return db()
      .insert(leadUndo)
      .values({
        lead_id: leadId,
        user_id: currentUserId(),
        label,
        snapshot_json: JSON.stringify(snapshot),
        created_at: nowIso(),
      })
      .returning({ id: leadUndo.id })
      .get().id;
  });
}

/** Restores the lead to how they were before action `undoId` */
export function undoAction(leadId: number, undoId: number): void {
  const row = db().select().from(leadUndo).where(eq(leadUndo.id, undoId)).get();
  if (!row || row.lead_id !== leadId) throw new NotFoundError('Action not found');
  if (row.undone_at) throw new ConflictError('Already undone.');
  const later = db()
    .select({ id: leadUndo.id })
    .from(leadUndo)
    .where(and(eq(leadUndo.lead_id, leadId), gt(leadUndo.id, undoId), isNull(leadUndo.undone_at)))
    .limit(1)
    .get();
  if (later)
    throw new ConflictError('You’ve logged something else for this client since: undo that first.');
  const snapshot = JSON.parse(row.snapshot_json) as Snapshot;
  const lead = getLeadRow(leadId);
  if (lead.status !== snapshot.afterStatus)
    throw new ConflictError('This client has changed step since: change it by hand.');

  transaction(() => {
    for (const id of snapshot.callIds) db().delete(callLogs).where(eq(callLogs.id, id)).run();
    if (snapshot.refused)
      emitModuleEvent('lead.unrefused', leadId, {
        callId: snapshot.callIds[0] ?? null,
        eventId: snapshot.eventIds?.[0] ?? null,
      });
    for (const id of snapshot.eventIds ?? [])
      db()
        .delete(leadEvents)
        .where(
          and(
            eq(leadEvents.id, id),
            eq(leadEvents.lead_id, leadId),
            eq(leadEvents.kind, 'status_note'),
          ),
        )
        .run();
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
      for (const { id, status, error } of sequence.emails)
        db()
          .update(outgoingEmails)
          .set({ status, error, updated_at: nowIso() })
          .where(and(eq(outgoingEmails.id, id), eq(outgoingEmails.status, 'canceled')))
          .run();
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
    db().update(leadUndo).set({ undone_at: nowIso() }).where(eq(leadUndo.id, undoId)).run();
    addEvent(leadId, 'action_undone', row.label);
  });
}
