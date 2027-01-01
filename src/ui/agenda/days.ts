/**
 * The agenda: everything to do, sorted by day. The same calculation as the record and “To do” (shared/stages.ts): a
 * callback moved on one side is moved on the other. A client never called is not there, they wait in “New”.
 */
import type { LeadSummary } from '../../shared/types';
import { daysBetween } from '../clients/dates-in-text';
import { isFirstCall, todosOf, type Todo } from '../stages';

export interface AgendaItem {
  key: string;
  lead: LeadSummary;
  todo: Todo;
}
export interface AgendaDay {
  /** A date on that day */
  at: string;
  items: AgendaItem[];
}
export interface Agenda {
  /** We wrote to them, no news since: the longest silence first */
  silent: AgendaItem[];
  /** Planned before today, oldest first */
  late: AgendaItem[];
  /** At the set time, then what is to do as soon as possible */
  today: AgendaItem[];
  /** Only the days with something on them */
  days: AgendaDay[];
}

/** A reply to give is a message to write */
export const AGENDA_KINDS = ['all', 'silent', 'meeting', 'call', 'email'] as const;
export type AgendaKind = (typeof AGENDA_KINDS)[number];
const kindOf = ({ kind }: Todo): AgendaKind => (kind === 'reply' ? 'email' : kind);

export function itemsOf(leads: LeadSummary[], now = new Date()): AgendaItem[] {
  return leads.flatMap((lead) =>
    todosOf(lead, now)
      .filter((todo) => !isFirstCall(lead, todo))
      .map((todo) => ({
        key: `${lead.id}-${todo.kind}${todo.kind === 'meeting' ? `-${todo.meeting.id}` : ''}`,
        lead,
        todo,
      })),
  );
}
export const ofKind = (items: AgendaItem[], kind: AgendaKind): AgendaItem[] =>
  kind === 'all' ? items : items.filter(({ todo }) => kindOf(todo) === kind);

export function agendaOf(items: AgendaItem[], now = new Date()): Agenda {
  const agenda: Agenda = { silent: [], late: [], today: [], days: [] };
  const byTime = [...items].sort((a, b) =>
    (a.todo.at ?? '9999').localeCompare(b.todo.at ?? '9999'),
  );
  for (const item of byTime) {
    if (item.todo.kind === 'silent') {
      agenda.silent.push(item);
      continue;
    }
    const { at } = item.todo;
    const days = at ? daysBetween(now, new Date(at)) : 0;
    if (days < 0) agenda.late.push(item);
    else if (!days || !at) agenda.today.push(item);
    else {
      const last = agenda.days.at(-1);
      if (last && !daysBetween(new Date(last.at), new Date(at))) last.items.push(item);
      else agenda.days.push({ at, items: [item] });
    }
  }
  const silence = ({ todo }: AgendaItem) => (todo.kind === 'silent' ? todo.days : 0);
  agenda.silent.sort((a, b) => silence(b) - silence(a));
  return agenda;
}

/** Interested, and nothing planned with them: the ones we forget. The first is the one left the longest. */
export const forgotten = (leads: LeadSummary[], now = new Date()): LeadSummary[] =>
  leads
    .filter(
      (lead) =>
        lead.role === 'interested' && lead.autoSequence !== 'active' && !todosOf(lead, now).length,
    )
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
