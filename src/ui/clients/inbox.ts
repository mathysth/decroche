/**
 * La boîte des clients : qui attend quelque chose maintenant, qui n'a jamais été appelé. Les jours suivants sont
 * dans l'agenda (agenda/days.ts). Une seule source pour la liste, le nombre dans la navigation, les appels enchaînés et « Au suivant ».
 */
import { computed, ref } from 'vue';

import { everOpened } from '../../shared/email-tracking';
import type { LeadSummary } from '../../shared/types';
import { leads } from '../leads';
import { isFirstCall, periodOf, todosOf, type Period, type Todo } from '../stages';

/** L'heure, à la minute près : un nouveau jour change ce qui est à faire sans recharger la page */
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

/** À égalité, le dernier ajouté : une liste relue garde le même ordre */
const byScore = (a: LeadSummary, b: LeadSummary) =>
  (b.fitScore ?? -1) - (a.fitScore ?? -1) || b.id - a.id;
/** La plus ancienne date d'abord ; sans date à la fin, les mieux notés d'abord */
const byDate = (kind: Todo['kind']) => (a: Entry, b: Entry) => {
  const at = ({ todos }: Entry) => todos.find((todo) => todo.kind === kind)?.at ?? '9999';
  return at(a).localeCompare(at(b)) || byScore(a.lead, b.lead);
};

/**
 * Ordre de travail d'une liste : la date la plus ancienne d'abord, « dès que possible » vaut aujourd'hui, rien de prévu à
 * la fin. À égalité, les mieux notés.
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

/* ---- À faire : une personne n'apparaît qu'une fois, pour la chose la plus pressée ------------------------------------- */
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

/* ---- Appels et e-mails, chacun dans son onglet : en retard, aujourd'hui, à venir -------------------------------------- */
/** Sa série d'e-mails attend un accord */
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
      // Une réponse à donner ou des e-mails à valider ont leur propre groupe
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
/** À appeler maintenant, y compris si une réponse ou un e-mail est aussi à traiter */
export const dueCalls = computed(() => [...calls.value.late, ...calls.value.today]);
/** Tout ce qu'il y a à écrire maintenant : réponses et e-mails à valider compris */
export const dueEmails = computed(() => [
  ...due.value.reply,
  ...toApprove.value,
  ...emails.value.late,
  ...emails.value.today,
]);

/* ---- E-mails partis, sans réponse : ceux qui les ouvrent d'abord, c'est là qu'un appel tombe bien ----------------------- */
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

/* ---- Nouveaux : les plus prometteurs d'abord ; ceux qu'on a déjà eus au téléphone sans décider, à la fin --------------- */
export const fresh = computed(() =>
  entries.value
    .filter((entry) => entry.todos.some((todo) => isFirstCall(entry.lead, todo)))
    .map((entry) => entry.lead)
    .sort((a, b) => Number(!!a.lastCallAt) - Number(!!b.lastCallAt) || byScore(a, b)),
);
