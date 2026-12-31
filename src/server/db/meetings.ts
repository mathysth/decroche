/** Rendez-vous d'un client, rentrés à la main : l'application est l'agenda, rien n'est relié à un autre calendrier. */
import type { Meeting, MeetingStatus } from '../../shared/types.js';
import { NotFoundError } from '../lib/errors.js';
import { currentUserId } from '../services/accounts/context.js';
import { db, nowIso } from './index.js';

export type MeetingFields = Omit<Meeting, 'id'>;

export function addMeeting(leadId: number, meeting: MeetingFields): number {
  const now = nowIso();
  const { lastInsertRowid } = db()
    .prepare(
      `INSERT INTO meetings (lead_id, at, place, contact_name, note, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      leadId,
      meeting.at,
      meeting.place,
      meeting.contactName,
      meeting.note,
      currentUserId(),
      now,
      now,
    );
  return Number(lastInsertRowid);
}

export function getMeeting(leadId: number, id: number): Meeting & { status: MeetingStatus } {
  const row = db()
    .prepare(
      `SELECT id, at, place, contact_name AS contactName, note, status FROM meetings WHERE id = ? AND lead_id = ?`,
    )
    .get(id, leadId) as (Meeting & { status: MeetingStatus }) | undefined;
  if (!row) throw new NotFoundError('Rendez-vous introuvable');
  return row;
}

export function updateMeeting(id: number, meeting: MeetingFields, status: MeetingStatus): void {
  db()
    .prepare(
      `UPDATE meetings SET at = ?, place = ?, contact_name = ?, note = ?, status = ?, updated_at = ? WHERE id = ?`,
    )
    .run(meeting.at, meeting.place, meeting.contactName, meeting.note, status, nowIso(), id);
}

export function removeMeeting(id: number): void {
  db().prepare('DELETE FROM meetings WHERE id = ?').run(id);
}
