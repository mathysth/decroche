/**
 * Where a client stands and what is left to do with them: the same calculation for the tabs, the search and the saved
 * lists. Nothing is stored: everything is derived from their stage, their emails and their replies.
 *
 * Journey order: to call → email to send → awaiting reply → reply received → converted client / closed. “Today” is not
 * a stage but a cross-cutting view: what needs an action today.
 */
import { isFollowUpDue } from './follow-up.js';
import { callsFirst, shouldWriteFirst } from './outbox.js';
import type { StatusRole } from './statuses.js';
import type { LeadSummary, Meeting } from './types.js';
import { STAGES } from './views.js';
import { tr } from './i18n.js';

export { STAGES };
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  to_call: tr('À appeler'),
  to_email: tr('E-mail à envoyer'),
  waiting: tr('En attente'),
  replied: tr('Réponse reçue'),
  won: tr('Client converti'),
  closed: tr('Perdu'),
  other: tr('Autres statuts'),
};

const isCallRole = (role: StatusRole) =>
  role === 'a_appeler' || role === 'pas_de_reponse' || role === 'rappeler';

/** Callback planned with an interested prospect, to do before any email */
export function isCallFirst(
  lead: Pick<LeadSummary, 'role' | 'nextActionAt' | 'followUp'> &
    Partial<Pick<LeadSummary, 'autoSequence'>>,
  now = new Date(),
): boolean {
  const emailing =
    !!lead.followUp || lead.autoSequence === 'pending_approval' || lead.autoSequence === 'active';
  return callsFirst({ role: lead.role, nextActionAt: lead.nextActionAt, emailing }, now);
}

/** What is left to do with a client. `at` null: as soon as possible */
export type Todo =
  | { kind: 'reply' | 'call' | 'email'; at: string | null }
  /** We wrote to them, no news since: follow up or close their file */
  | { kind: 'silent'; at: null; days: number }
  | { kind: 'meeting'; at: string; meeting: Meeting };

/** With no reply after this many days, they come back up on their own */
export const SILENT_DAYS = 6;

/** They come back up if nothing else is planned with them: a chosen date means they will not be forgotten */
function silentTodo(lead: LeadSummary, now: Date): Todo | null {
  if (!lead.awaitingSince || lead.replyAt || lead.meetings.length) return null;
  if (lead.nextActionAt || lead.emailDueAt) return null;
  if (lead.autoSequence === 'active' || lead.autoSequence === 'pending_approval') return null;
  // A call after the email pushes it back accordingly
  const since = [lead.awaitingSince, lead.lastContactAt ?? ''].sort().at(-1)!;
  const day = (date: Date) => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(new Date(since))) / 86_400_000);
  return days >= SILENT_DAYS ? { kind: 'silent', at: null, days } : null;
}

const meetingsOf = (lead: LeadSummary): Todo[] =>
  lead.meetings.map((meeting) => ({ kind: 'meeting', at: meeting.at, meeting }));

/** Only what has a chosen date */
const dated = ({ nextActionAt, emailDueAt }: LeadSummary): Todo[] => [
  ...(nextActionAt ? [{ kind: 'call' as const, at: nextActionAt }] : []),
  ...(emailDueAt ? [{ kind: 'email' as const, at: emailDueAt }] : []),
];

/**
 * Everything left to do, regardless of the stage: an interested client can be due a callback AND waiting for an email.
 * Empty: nothing planned, or a sequence running on its own.
 */
export function todosOf(lead: LeadSummary, now = new Date()): Todo[] {
  if (lead.role === 'ne_plus_contacter') return [];
  const todos = meetingsOf(lead);
  // They paid: we no longer canvass them, but what was planned with them and their replies are still to be handled
  if (lead.role === 'converti') {
    if (lead.replyAt) todos.push({ kind: 'reply', at: null });
    return [...todos, ...dated(lead)];
  }
  const silent = silentTodo(lead, now);
  if (silent) return [silent];
  // Not interested, but we promised to call back or write: only what has a date
  if (lead.role === 'pas_interesse') {
    return [...todos, ...dated(lead)];
  }
  if (lead.replyAt) todos.push({ kind: 'reply', at: null });

  const writesFirst = lead.followUpStage === 'not_started' && shouldWriteFirst(lead);
  // A chosen date is always to be done. The new attempt after “No answer” gives way to emails.
  const agreed = lead.role !== 'pas_de_reponse';
  const emailsInstead =
    !!lead.replyAt ||
    !!lead.followUp ||
    lead.autoSequence === 'pending_approval' ||
    lead.autoSequence === 'active' ||
    lead.followUpStage === 'finished' ||
    writesFirst;
  if (agreed && lead.nextActionAt) todos.push({ kind: 'call', at: lead.nextActionAt });
  else if (isCallRole(lead.role) && !emailsInstead)
    todos.push({ kind: 'call', at: lead.nextActionAt });

  if (lead.emailDueAt) todos.push({ kind: 'email', at: lead.emailDueAt });
  else if (lead.replyAt) return todos;
  else if (lead.autoSequence === 'pending_approval') todos.push({ kind: 'email', at: null });
  else if (lead.autoSequence === 'active') return todos;
  else if (lead.followUp) todos.push({ kind: 'email', at: lead.followUp.dueAt });
  else if (writesFirst && !isCallFirst(lead, now)) todos.push({ kind: 'email', at: null });
  return todos;
}

const isTodoDue = (todo: Todo, now: Date) =>
  !todo.at || new Date(todo.at).getTime() <= endOfToday(now);

/** To do today or overdue */
export function dueTodos(lead: LeadSummary, now = new Date()): Todo[] {
  return todosOf(lead, now).filter((todo) => isTodoDue(todo, now));
}

/** Planned callback (“Call back”), except for clients never called */
export function hasCallback(lead: LeadSummary, now = new Date()): boolean {
  return todosOf(lead, now).some(
    (todo) => todo.kind === 'call' && (todo.at !== null || lead.role === 'rappeler'),
  );
}

/** Email to send: due, or planned by hand. A sequence's upcoming follow-ups are not one yet */
export function hasEmailTodo(lead: LeadSummary, now = new Date()): boolean {
  return todosOf(lead, now).some(
    (todo) => todo.kind === 'email' && (!!lead.emailDueAt || isTodoDue(todo, now)),
  );
}

/** Main stage, for filing and sorting: the first thing to do, otherwise where they stand */
export function stageOf(lead: LeadSummary, now = new Date()): Stage {
  if (lead.role === 'converti') return 'won';
  if (lead.role === 'pas_interesse' || lead.role === 'ne_plus_contacter') return 'closed';
  if (lead.replyAt) return 'replied';
  // Custom status: neither a call session nor an email to send
  if (lead.role === 'libre') return 'other';
  if (isCallFirst(lead, now)) return 'to_call';
  if (lead.emailDueAt && isTodoDue({ kind: 'email', at: lead.emailDueAt }, now)) return 'to_email';
  // Automatic sequence to approve in “To send”
  if (lead.autoSequence === 'pending_approval') return 'to_email';
  if (lead.autoSequence === 'active') return 'waiting';
  // Manual sequence: follow-up due today or overdue, otherwise we wait for the next one
  if (lead.followUp) return isFollowUpDue(lead.followUp, now) ? 'to_email' : 'waiting';
  if (lead.followUpStage === 'finished') return 'waiting';
  // Never reached, email requested or form: the first message comes before the call
  if (lead.followUpStage === 'not_started' && shouldWriteFirst(lead)) return 'to_email';
  if (isCallRole(lead.role)) return 'to_call';
  // Interested, and they do not have the link yet: the first email is to be sent
  if (lead.followUpStage === 'not_started' && !lead.linkSentAt) return 'to_email';
  // Follow-ups stopped after a logged outcome: planned callback, otherwise we wait
  return lead.nextActionAt ? 'to_call' : 'waiting';
}

function endOfToday(now: Date): number {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return end.getTime();
}

/** Never called, no date: they wait in “New”, not in “To do” */
export const isFirstCall = (lead: Pick<LeadSummary, 'role'>, todo: Todo): boolean =>
  todo.kind === 'call' && !todo.at && lead.role === 'a_appeler';

/** When a call or an email is planned; with no date, it is for today */
export const PERIODS = ['late', 'today', 'later'] as const;
export type Period = (typeof PERIODS)[number];
/** Null: nothing of this kind to do with them, or they have never been called and wait in “New” */
export function periodOf(
  lead: LeadSummary,
  kind: 'call' | 'email',
  now = new Date(),
): Period | null {
  const todo = todosOf(lead, now).find((item) => item.kind === kind);
  if (!todo || isFirstCall(lead, todo)) return null;
  if (!isTodoDue(todo, now)) return 'later';
  return todo.at && new Date(todo.at).getTime() < new Date(now).setHours(0, 0, 0, 0)
    ? 'late'
    : 'today';
}

/**
 * To do today: replies received, emails and calls planned for today or overdue. The same clients as the “To do” tab.
 */
export function isToday(lead: LeadSummary, now = new Date()): boolean {
  return dueTodos(lead, now).some((todo) => !isFirstCall(lead, todo));
}

/** List filters: “All”, “Today”, then each stage. The same everywhere, with their count. */
export const SEGMENTS = ['all', 'today', ...STAGES] as const;
export type Segment = (typeof SEGMENTS)[number];

export const SEGMENT_LABELS: Record<Segment, string> = {
  today: tr('Aujourd’hui'),
  ...STAGE_LABELS,
  all: tr('Tous'),
};

export function inSegment(lead: LeadSummary, segment: Segment, now = new Date()): boolean {
  if (segment === 'all') return true;
  if (segment === 'today') return isToday(lead, now);
  // The same client can be due a call and waiting for an email: they are in both
  if (segment === 'to_call') return todosOf(lead, now).some((todo) => todo.kind === 'call');
  if (segment === 'to_email') return hasEmailTodo(lead, now);
  return stageOf(lead, now) === segment;
}

export function isSegment(value: unknown): value is Segment {
  return typeof value === 'string' && (SEGMENTS as readonly string[]).includes(value);
}
