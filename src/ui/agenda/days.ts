/**
 * L'agenda : tout ce qui est à faire, rangé par jour. Le même calcul que la fiche et « À faire » (shared/stages.ts) : un
 * rappel déplacé d'un côté l'est de l'autre. Un client jamais appelé n'y est pas, il attend dans « Nouveaux ».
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
  /** Une date de ce jour-là */
  at: string;
  items: AgendaItem[];
}
export interface Agenda {
  /** On leur a écrit, plus de nouvelles : le plus long silence d'abord */
  silent: AgendaItem[];
  /** Prévu avant aujourd'hui, le plus ancien d'abord */
  late: AgendaItem[];
  /** À l'heure dite, puis ce qui est à faire dès que possible */
  today: AgendaItem[];
  /** Seulement les jours où il y a quelque chose */
  days: AgendaDay[];
}

/** Une réponse à donner est un message à écrire */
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

/** Intéressés, et rien de prévu avec eux : ceux qu'on oublie. Le premier est celui qu'on a laissé le plus longtemps. */
export const forgotten = (leads: LeadSummary[], now = new Date()): LeadSummary[] =>
  leads
    .filter(
      (lead) =>
        lead.role === 'interesse' && lead.autoSequence !== 'active' && !todosOf(lead, now).length,
    )
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
