/**
 * The client inbox: who is waiting for something now, who has never been called. The following days are in the calendar
 * (agenda/days.ts). A single source for the list, the count in the navigation, call runs and “Next”.
 */
import { computed, ref } from 'vue';

import { everOpened } from '../../shared/email-tracking';
import type { LeadSummary } from '../../shared/types';
import { leads } from '../leads';
import { isFirstCall, periodOf, todosOf, type Period, type Todo } from '../stages';

/** The time, to the minute: a new day changes what's to do without reloading the page */
export const now = ref(new Date());
setInterval(() => (now.value = new Date()), 60_000);

interface Entry {
  lead: LeadSummary;
  todos: Todo[];
}
const entries = computed<Entry[]>(() =>
  leads.value.flatMap((lead) => {
    const todos = todosOf(lead, now.value);
    return todos.length ? [{ lead, todos }] : [];
  }),
);

function endOfToday(): number {
  const end = new Date(now.value);
  end.setHours(23, 59, 59, 999);
  return end.getTime();
}
const isDue = (todo: Todo) => !todo.at || new Date(todo.at).getTime() <= endOfToday();

/** On a tie, the last added: a reread list keeps the same order */
const byScore = (a: LeadSummary, b: LeadSummary) =>
  (b.fitScore ?? -1) - (a.fitScore ?? -1) || b.id - a.id;
/** Oldest date first; undated at the end, highest scores first */
const byDate = (kind: Todo['kind']) => (a: Entry, b: Entry) => {
  const at = ({ todos }: Entry) => todos.find((todo) => todo.kind === kind)?.at ?? '9999';
  return at(a).localeCompare(at(b)) || byScore(a.lead, b.lead);
};

/**
 * Working order of a list: oldest date first, “as soon as possible” counts as today, nothing planned at the end. On a
 * tie, highest scores.
 */
export function byUrgency(list: LeadSummary[]): LeadSummary[] {
  const rank = (lead: LeadSummary) => {
    const dates = todosOf(lead, now.value).map(({ at }) => (at ? Date.parse(at) : +now.value));
    return dates.length ? Math.min(...dates) : Infinity;
  };
  const ranks = new Map(list.map((lead) => [lead.id, rank(lead)]));
  return [...list].sort((a, b) => {
    const [x, y] = [ranks.get(a.id)!, ranks.get(b.id)!];
    return x === y ? byScore(a, b) : x - y;
  });
}

const silentDays = ({ todos }: Entry) =>
  todos.reduce((days, todo) => (todo.kind === 'silent' ? todo.days : days), 0);

/* ---- To do: a person appears only once, for the most urgent thing ----------------------------------------------------- */
export type DueKind = 'meeting' | 'reply' | 'silent' | 'call' | 'email' | 'approve';
export const due = computed<Record<DueKind, LeadSummary[]>>(() => {
  const groups: Record<DueKind, Entry[]> = {
    meeting: [],
    reply: [],
    silent: [],
    call: [],
    email: [],
    approve: [],
  };
  for (const entry of entries.value) {
    const todos = entry.todos.filter((todo) => isDue(todo) && !isFirstCall(entry.lead, todo));
    const has = (kind: Todo['kind']) => todos.some((todo) => todo.kind === kind);
    if (has('reply')) groups.reply.push(entry);
    else if (has('meeting')) groups.meeting.push(entry);
    else if (has('silent')) groups.silent.push(entry);
    else if (has('call')) groups.call.push(entry);
    else if (has('email'))
      groups[
        entry.lead.autoSequence === 'pending_approval' && !entry.lead.emailDueAt
          ? 'approve'
          : 'email'
      ].push(entry);
  }
  const list = (group: Entry[]) => group.map((entry) => entry.lead);
  return {
    meeting: list(groups.meeting.sort(byDate('meeting'))),
    reply: list(
      groups.reply.sort((a, b) => (a.lead.replyAt ?? '').localeCompare(b.lead.replyAt ?? '')),
    ),
    silent: list(groups.silent.sort((a, b) => silentDays(b) - silentDays(a))),
    call: list(groups.call.sort(byDate('call'))),
    email: list(groups.email.sort(byDate('email'))),
    approve: list(groups.approve.sort((a, b) => byScore(a.lead, b.lead))),
  };
});
export const dueLeads = computed(() => [
  ...due.value.meeting,
  ...due.value.reply,
  ...due.value.silent,
  ...due.value.call,
  ...due.value.email,
  ...due.value.approve,
]);
export const dueCount = computed(() => dueLeads.value.length);

/* ---- Calls and e-mails, each in its tab: late, today, upcoming -------------------------------------------------------- */
/** Their e-mail sequence is waiting for approval */
const waitsApproval = (lead: LeadSummary): boolean =>
  !lead.replyAt &&
  !lead.emailDueAt &&
  lead.autoSequence === 'pending_approval' &&
  todosOf(lead, now.value).some(({ kind }) => kind === 'email');
const byPeriod = (kind: 'call' | 'email') =>
  computed<Record<Period, LeadSummary[]>>(() => {
    const groups: Record<Period, Entry[]> = { late: [], today: [], later: [] };
    for (const entry of entries.value) {
      const { lead } = entry;
      // A reply to give or e-mails to approve have their own group
      if (kind === 'email' && (lead.replyAt || waitsApproval(lead))) continue;
      const period = periodOf(lead, kind, now.value);
      if (period) groups[period].push(entry);
    }
    const list = (group: Entry[]) => group.sort(byDate(kind)).map(({ lead }) => lead);
    return { late: list(groups.late), today: list(groups.today), later: list(groups.later) };
  });
export const toApprove = computed(() =>
  entries.value
    .map(({ lead }) => lead)
    .filter(waitsApproval)
    .sort(byScore),
);
export const calls = byPeriod('call');
export const emails = byPeriod('email');
/** To call now, including when a reply or an e-mail also needs handling */
export const dueCalls = computed(() => [...calls.value.late, ...calls.value.today]);
/** Everything there is to write now: replies and e-mails to approve included */
export const dueEmails = computed(() => [
  ...due.value.reply,
  ...toApprove.value,
  ...emails.value.late,
  ...emails.value.today,
]);

/* ---- E-mails sent, no reply: those who open them first, that's where a call lands well ---------------------------------- */
const unanswered = computed(() => {
  const above = new Set([...dueEmails.value, ...emails.value.later].map(({ id }) => id));
  return leads.value.filter(
    (lead) => lead.sentEmails && lead.awaitingSince && !lead.replyAt && !above.has(lead.id),
  );
});
export const openedEmails = computed(() =>
  unanswered.value
    .filter(({ sentEmails }) => everOpened(sentEmails!) === 'yes')
    .sort((a, b) =>
      (b.sentEmails!.last.lastOpenedAt ?? '').localeCompare(a.sentEmails!.last.lastOpenedAt ?? ''),
    ),
);
const bySent = (state: 'maybe' | 'no') =>
  unanswered.value
    .filter(({ sentEmails }) => everOpened(sentEmails!) === state)
    .sort((a, b) => b.sentEmails!.last.sentAt.localeCompare(a.sentEmails!.last.sentAt));
export const maybeOpenedEmails = computed(() => bySent('maybe'));
export const neverOpenedEmails = computed(() => bySent('no'));

/* ---- New: most promising first; those already reached by phone without deciding, at the end ---------------------------- */
export const fresh = computed(() =>
  entries.value
    .filter((entry) => entry.todos.some((todo) => isFirstCall(entry.lead, todo)))
    .map((entry) => entry.lead)
    .sort((a, b) => Number(!!a.lastCallAt) - Number(!!b.lastCallAt) || byScore(a, b)),
);
