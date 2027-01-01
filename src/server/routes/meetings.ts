/** A client's meetings: /leads/:id/meetings. Every response is the updated record, as for its other actions. */
import { Router } from 'express';
import { z } from 'zod';

import { MEETING_STATUSES } from '../../shared/types.js';
import { transaction } from '../db/index.js';
import { addEvent, getLeadRow, removeLastEvent } from '../db/leads.js';
import { addMeeting, getMeeting, removeMeeting, updateMeeting } from '../db/meetings.js';
import { leadParamGuard } from '../services/accounts/access.js';
import { idParam, parseBody, parseId } from './http.js';
import { leadDetail } from './leads.js';

export const meetingsRouter = Router();
meetingsRouter.param('id', leadParamGuard);

const EVENTS = { held: 'meeting_held', missed: 'meeting_missed' } as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);
const MeetingBody = z.object({
  at: z.string().datetime({ offset: true }),
  /** Video call link, or address */
  place: text(500).default(null),
  contactName: text(120).default(null),
  note: text(2000).default(null),
});
const MeetingPatch = z
  .object({
    at: MeetingBody.shape.at,
    place: text(500),
    contactName: text(120),
    note: text(2000),
    status: z.enum(MEETING_STATUSES),
    /** What we took away from it, kept in the conversation */
    summary: text(2000),
  })
  .partial();

meetingsRouter.post('/:id/meetings', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  addMeeting(id, parseBody(MeetingBody, req.body));
  res.json(leadDetail(id));
});

meetingsRouter.patch('/:id/meetings/:meetingId', (req, res) => {
  const id = idParam(req);
  const meeting = getMeeting(id, parseId(req.params.meetingId));
  const { status = meeting.status, summary, ...changes } = parseBody(MeetingPatch, req.body);
  transaction(() => {
    updateMeeting(meeting.id, { ...meeting, ...changes }, status);
    if (status === meeting.status) return;
    // “Cancel”: the line written in the conversation goes away with it
    if (meeting.status !== 'planned') removeLastEvent(id, EVENTS[meeting.status]);
    if (status !== 'planned') addEvent(id, EVENTS[status], summary);
  });
  res.json(leadDetail(id));
});

meetingsRouter.delete('/:id/meetings/:meetingId', (req, res) => {
  const id = idParam(req);
  removeMeeting(getMeeting(id, parseId(req.params.meetingId)).id);
  res.json(leadDetail(id));
});
