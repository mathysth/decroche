/** Ce qui s'est dit avec un client, en lignes courtes pour l'IA : appels, notes, e-mails partis et reçus */
import { readStatusNote } from '../../../shared/status-notes.js';
import { CALL_OUTCOME_LABELS, isEmailKind, type CallOutcome } from '../../../shared/types.js';
import { db } from '../../db/index.js';
import { getTexts } from '../../db/leads.js';

const LINE_MAX = 900;
const short = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > LINE_MAX ? `${line.slice(0, LINE_MAX)}…` : line;
};

const EVENTS: Record<string, string> = {
  note: 'Note interne',
  message_sent: 'E-mail envoyé',
  email_reply: 'Sa réponse',
  reply_positive: 'Il a répondu, intéressé',
  reply_negative: 'Il a répondu, pas intéressé',
  meeting_booked: 'Rendez-vous pris',
};

/** Du plus ancien au plus récent. Les notes gardées hors de l'IA n'y sont pas. */
export function leadHistory(leadId: number, max = 15): string[] {
  const calls = db()
    .prepare('SELECT at, outcome, note, include_in_ai AS included FROM call_logs WHERE lead_id = ?')
    .all(leadId) as { at: string; outcome: CallOutcome; note: string | null; included: number }[];
  const events = db()
    .prepare(
      `SELECT at, kind, detail FROM lead_events WHERE lead_id = ? AND include_in_ai = 1
       AND kind IN ('status_note', ${Object.keys(EVENTS)
         .map((kind) => `'${kind}'`)
         .join(', ')})`,
    )
    .all(leadId) as { at: string; kind: string; detail: string | null }[];

  const lines = [
    ...calls.map(({ at, outcome, note, included }) => ({
      at,
      text: `Appel, ${CALL_OUTCOME_LABELS[outcome].toLowerCase()}${note && included ? ` : ${note}` : ''}`,
    })),
    ...getTexts(leadId)
      .filter((text) => isEmailKind(text.kind) && text.sentAt)
      .map((text) => ({
        at: text.sentAt!,
        text: `E-mail envoyé : ${text.subject ?? ''} : ${text.body}`,
      })),
    ...events.flatMap(({ at, kind, detail }) => {
      if (kind !== 'status_note')
        return [{ at, text: `${EVENTS[kind]}${detail ? ` : ${detail}` : ''}` }];
      const note = readStatusNote(detail);
      return note ? [{ at, text: `Statut « ${note.label} » : ${note.note}` }] : [];
    }),
  ];
  return lines
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-max)
    .map(({ at, text }) => `${at.slice(0, 10)}, ${short(text)}`);
}
