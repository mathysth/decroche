/**
 * Où en est un client et ce qu'il reste à faire avec lui : le même calcul pour les onglets, la
 * recherche et les listes gardées. Rien n'est enregistré : tout se déduit de son étape, de ses e-mails et de ses
 * réponses.
 *
 * Ordre du parcours : à appeler → e-mail à envoyer → en attente de réponse → réponse reçue → client converti / clos.
 * « Aujourd'hui » n'est pas une étape mais une vue transversale : ce qui demande une action aujourd'hui.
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

/** Rappel prévu avec un prospect intéressé, à faire avant tout e-mail */
export function isCallFirst(
  lead: Pick<LeadSummary, 'role' | 'nextActionAt' | 'followUp'> &
    Partial<Pick<LeadSummary, 'autoSequence'>>,
  now = new Date(),
): boolean {
  const emailing =
    !!lead.followUp || lead.autoSequence === 'pending_approval' || lead.autoSequence === 'active';
  return callsFirst({ role: lead.role, nextActionAt: lead.nextActionAt, emailing }, now);
}

/** Ce qu'il reste à faire avec un client. `at` null : dès que possible */
export type Todo =
  | { kind: 'reply' | 'call' | 'email'; at: string | null }
  /** On lui a écrit, plus de nouvelles : le relancer ou fermer son dossier */
  | { kind: 'silent'; at: null; days: number }
  | { kind: 'meeting'; at: string; meeting: Meeting };

/** Sans réponse au bout de tant de jours, il remonte tout seul */
export const SILENT_DAYS = 6;

/** Il remonte s'il n'y a rien d'autre de prévu avec lui : une date choisie veut dire qu'on ne l'oublie pas */
function silentTodo(lead: LeadSummary, now: Date): Todo | null {
  if (!lead.awaitingSince || lead.replyAt || lead.meetings.length) return null;
  if (lead.nextActionAt || lead.emailDueAt) return null;
  if (lead.autoSequence === 'active' || lead.autoSequence === 'pending_approval') return null;
  // Un appel depuis l'e-mail repousse d'autant
  const since = [lead.awaitingSince, lead.lastContactAt ?? ''].sort().at(-1)!;
  const day = (date: Date) => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(new Date(since))) / 86_400_000);
  return days >= SILENT_DAYS ? { kind: 'silent', at: null, days } : null;
}

const meetingsOf = (lead: LeadSummary): Todo[] =>
  lead.meetings.map((meeting) => ({ kind: 'meeting', at: meeting.at, meeting }));

/** Seulement ce qui a une date choisie */
const dated = ({ nextActionAt, emailDueAt }: LeadSummary): Todo[] => [
  ...(nextActionAt ? [{ kind: 'call' as const, at: nextActionAt }] : []),
  ...(emailDueAt ? [{ kind: 'email' as const, at: emailDueAt }] : []),
];

/**
 * Tout ce qu'il reste à faire, indépendamment de l'étape : un client intéressé peut être à rappeler ET attendre un
 * e-mail. Vide : rien de prévu, ou une séquence qui tourne toute seule.
 */
export function todosOf(lead: LeadSummary, now = new Date()): Todo[] {
  if (lead.role === 'ne_plus_contacter') return [];
  const todos = meetingsOf(lead);
  // Il a payé : on ne le démarche plus, mais ce qu'on a prévu avec lui et ses réponses restent à faire
  if (lead.role === 'converti') {
    if (lead.replyAt) todos.push({ kind: 'reply', at: null });
    return [...todos, ...dated(lead)];
  }
  const silent = silentTodo(lead, now);
  if (silent) return [silent];
  // Pas intéressé, mais on a promis de le rappeler ou de lui écrire : seulement ce qui a une date
  if (lead.role === 'pas_interesse') {
    return [...todos, ...dated(lead)];
  }
  if (lead.replyAt) todos.push({ kind: 'reply', at: null });

  const writesFirst = lead.followUpStage === 'not_started' && shouldWriteFirst(lead);
  // Une date choisie est toujours à faire. Le nouvel essai après « Pas de réponse » s'efface devant les e-mails.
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

/** À faire aujourd'hui ou en retard */
export function dueTodos(lead: LeadSummary, now = new Date()): Todo[] {
  return todosOf(lead, now).filter((todo) => isTodoDue(todo, now));
}

/** Rappel prévu (« À rappeler »), à l'exception des clients jamais appelés */
export function hasCallback(lead: LeadSummary, now = new Date()): boolean {
  return todosOf(lead, now).some(
    (todo) => todo.kind === 'call' && (todo.at !== null || lead.role === 'rappeler'),
  );
}

/** E-mail à envoyer : dû, ou prévu à la main. Les relances à venir d'une séquence n'en sont pas encore */
export function hasEmailTodo(lead: LeadSummary, now = new Date()): boolean {
  return todosOf(lead, now).some(
    (todo) => todo.kind === 'email' && (!!lead.emailDueAt || isTodoDue(todo, now)),
  );
}

/** Étape principale, pour ranger et trier : la première chose à faire, sinon où il en est */
export function stageOf(lead: LeadSummary, now = new Date()): Stage {
  if (lead.role === 'converti') return 'won';
  if (lead.role === 'pas_interesse' || lead.role === 'ne_plus_contacter') return 'closed';
  if (lead.replyAt) return 'replied';
  // Statut libre : ni session d'appels ni e-mail à envoyer
  if (lead.role === 'libre') return 'other';
  if (isCallFirst(lead, now)) return 'to_call';
  if (lead.emailDueAt && isTodoDue({ kind: 'email', at: lead.emailDueAt }, now)) return 'to_email';
  // Séquence automatique à valider dans « À envoyer »
  if (lead.autoSequence === 'pending_approval') return 'to_email';
  if (lead.autoSequence === 'active') return 'waiting';
  // Séquence à la main : relance due aujourd'hui ou en retard, sinon on attend la suivante
  if (lead.followUp) return isFollowUpDue(lead.followUp, now) ? 'to_email' : 'waiting';
  if (lead.followUpStage === 'finished') return 'waiting';
  // Jamais joint, e-mail demandé ou formulaire : le premier message passe avant l'appel
  if (lead.followUpStage === 'not_started' && shouldWriteFirst(lead)) return 'to_email';
  if (isCallRole(lead.role)) return 'to_call';
  // Intéressé, et il n'a pas encore le lien : le premier e-mail est à envoyer
  if (lead.followUpStage === 'not_started' && !lead.linkSentAt) return 'to_email';
  // Relances arrêtées après une issue notée : rappel prévu, sinon on attend
  return lead.nextActionAt ? 'to_call' : 'waiting';
}

function endOfToday(now: Date): number {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return end.getTime();
}

/** Jamais appelé, sans date : il attend dans « Nouveaux », pas dans « À faire » */
export const isFirstCall = (lead: Pick<LeadSummary, 'role'>, todo: Todo): boolean =>
  todo.kind === 'call' && !todo.at && lead.role === 'a_appeler';

/** Quand un appel ou un e-mail est prévu ; sans date, c'est pour aujourd'hui */
export const PERIODS = ['late', 'today', 'later'] as const;
export type Period = (typeof PERIODS)[number];
/** Null : rien de ce genre à faire avec lui, ou il n'a jamais été appelé et attend dans « Nouveaux » */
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
 * À faire aujourd'hui : les réponses reçues, les e-mails et les appels prévus aujourd'hui ou en retard. Les mêmes clients
 * que l'onglet « À faire ».
 */
export function isToday(lead: LeadSummary, now = new Date()): boolean {
  return dueTodos(lead, now).some((todo) => !isFirstCall(lead, todo));
}

/** Filtres des listes : « Tous », « Aujourd'hui », puis chaque étape. Les mêmes partout, avec leur nombre. */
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
  // Un même client peut être à appeler et attendre un e-mail : il est dans les deux
  if (segment === 'to_call') return todosOf(lead, now).some((todo) => todo.kind === 'call');
  if (segment === 'to_email') return hasEmailTodo(lead, now);
  return stageOf(lead, now) === segment;
}

export function isSegment(value: unknown): value is Segment {
  return typeof value === 'string' && (SEGMENTS as readonly string[]).includes(value);
}
