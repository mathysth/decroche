/** What was said with a client, in short lines for the AI: calls, notes, e-mails sent and received */
import { and, eq, inArray } from 'drizzle-orm';

import { readStatusNote } from '../../../shared/status-notes.js';
import { CALL_OUTCOME_LABELS, isEmailKind, type LeadEventKind } from '../../../shared/types.js';
import { db } from '../../db/index.js';
import { getTexts } from '../../db/leads.js';
import { callLogs, leadEvents } from '../../db/schema/index.js';

const LINE_MAX = 900;
const short = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > LINE_MAX ? `${line.slice(0, LINE_MAX)}…` : line;
};

const EVENTS: Partial<Record<LeadEventKind, string>> = {
  note: 'Internal note',
  message_sent: 'Email sent',
  email_reply: 'Their reply',
  reply_positive: 'They replied, interested',
  reply_negative: 'They replied, not interested',
  meeting_booked: 'Meeting booked',
};
const TOLD_TO_AI = ['status_note', ...Object.keys(EVENTS)] as LeadEventKind[];

/** From oldest to newest. Notes kept out of the AI are not in it. */
export function leadHistory(leadId: number, max = 15): string[] {
  const calls = db()
    .select({
      at: callLogs.at,
      outcome: callLogs.outcome,
      note: callLogs.note,
      included: callLogs.include_in_ai,
    })
    .from(callLogs)
    .where(eq(callLogs.lead_id, leadId))
    .all();
  const events = db()
    .select({ at: leadEvents.at, kind: leadEvents.kind, detail: leadEvents.detail })
    .from(leadEvents)
    .where(
      and(
        eq(leadEvents.lead_id, leadId),
        eq(leadEvents.include_in_ai, 1),
        inArray(leadEvents.kind, TOLD_TO_AI),
      ),
    )
    .all();

  const lines = [
    ...calls.map(({ at, outcome, note, included }) => ({
      at,
      text: `Call, ${CALL_OUTCOME_LABELS[outcome].toLowerCase()}${note && included ? `: ${note}` : ''}`,
    })),
    ...getTexts(leadId)
      .filter((text) => isEmailKind(text.kind) && text.sentAt)
      .map((text) => ({
        at: text.sentAt!,
        text: `Email sent: ${text.subject ?? ''}: ${text.body}`,
      })),
    ...events.flatMap(({ at, kind, detail }) => {
      if (kind !== 'status_note')
        return [{ at, text: `${EVENTS[kind]}${detail ? ` : ${detail}` : ''}` }];
      const note = readStatusNote(detail);
      return note ? [{ at, text: `Status “${note.label}”: ${note.note}` }] : [];
    }),
  ];
  return lines
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-max)
    .map(({ at, text }) => `${at.slice(0, 10)}, ${short(text)}`);
}
