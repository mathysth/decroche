/** A client's appointments, entered by hand: the application is the calendar, nothing is connected to another one. */
import { and, eq } from 'drizzle-orm';

import type { Meeting, MeetingStatus } from '../../shared/types.js';
import { NotFoundError } from '../lib/errors.js';
import { currentUserId } from '../services/accounts/context.js';
import { db, nowIso } from './index.js';
import { meetings } from './schema/index.js';

export type MeetingFields = Omit<Meeting, 'id'>;

export function addMeeting(leadId: number, meeting: MeetingFields): number {
  const now = nowIso();
  return db()
    .insert(meetings)
    .values({
      lead_id: leadId,
      at: meeting.at,
      place: meeting.place,
      contact_name: meeting.contactName,
      note: meeting.note,
      user_id: currentUserId(),
      created_at: now,
      updated_at: now,
    })
    .returning({ id: meetings.id })
    .get().id;
}

export function getMeeting(leadId: number, id: number): Meeting & { status: MeetingStatus } {
  const row = db()
    .select({
      id: meetings.id,
      at: meetings.at,
      place: meetings.place,
      contactName: meetings.contact_name,
      note: meetings.note,
      status: meetings.status,
    })
    .from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.lead_id, leadId)))
    .get();
  if (!row) throw new NotFoundError('Meeting not found');
  return row;
}

export function updateMeeting(id: number, meeting: MeetingFields, status: MeetingStatus): void {
  db()
    .update(meetings)
    .set({
      at: meeting.at,
      place: meeting.place,
      contact_name: meeting.contactName,
      note: meeting.note,
      status,
      updated_at: nowIso(),
    })
    .where(eq(meetings.id, id))
    .run();
}

export function removeMeeting(id: number): void {
  db().delete(meetings).where(eq(meetings.id, id)).run();
}
