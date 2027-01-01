/**
 * How we talk about a client and about time in the inbox: “Lyon, 300-seat venue”, “Tomorrow”, “2 days late”. Everyday
 * words, never “23/12/2026 10:00”.
 */
import { formatter } from '../../shared/base';

import { parseCallScript } from '../../shared/call-script';
import { contactNameOf } from '../../shared/contacts';
import { currentLocale, tr } from '../../shared/i18n';
import { richTextExcerpt } from '../../shared/rich-text';
import { kindLabel, leadKind, usualKind } from '../../shared/trade';
import type { LeadDetail, LeadSummary } from '../../shared/types';
import { capitalize, displayPhone } from '../format';
import { hostOf, leadName } from '../leads';
import { moduleOpening } from '../modules/registry';
import { todosOf, type Todo } from '../stages';
import { daysBetween, workday } from './dates-in-text';
import { now, type DueKind } from './inbox';

const fmt = formatter(currentLocale());

/** “Lyon, 300-seat venue”; without a record, whatever we have to recognize them */
export function factsOf(
  lead: Pick<LeadSummary, 'activity' | 'capacity' | 'city' | 'website' | 'email' | 'phone'>,
): string {
  const { activity, capacity: seats } = lead;
  const sized = seats && leadKind(activity)?.sized;
  const kind = !activity ? '' : sized ? tr(sized, { seats }) : kindLabel(activity).toLowerCase();
  return capitalize(
    [lead.city, kind].filter(Boolean).join(', ') ||
      hostOf(lead.website) ||
      lead.email ||
      displayPhone(lead.phone),
  );
}

/** “Anne, 06 12 34 56 78” when we know whose number or address this is */
export function withName(lead: Pick<LeadSummary, 'contactNames'>, contact: string): string {
  const name = contactNameOf(lead, contact);
  return name ? tr('{name}, {contact}', { name, contact }) : contact;
}

/** Their contact details, to paste elsewhere: one per line */
export const contactsText = (lead: LeadDetail): string =>
  [
    leadName(lead),
    lead.phonesToCall.map(({ label }) => withName(lead, label)).join(', ') ||
      displayPhone(lead.phone),
    lead.emails.map((email) => withName(lead, email)).join(', ') || lead.email,
    lead.website,
    ...lead.otherWebsites,
    lead.record?.address ?? lead.city,
  ]
    .filter(Boolean)
    .join('\n');

/** “Camille” for “Camille Durand”; “M. Durand” stays whole; nothing if we don't know who we're talking to */
export function firstName(lead: Pick<LeadSummary, 'contactName'>): string {
  const name = lead.contactName?.trim() ?? '';
  return /^(?:mr?s?|mme|mlle|dr|me)\b\.?/i.test(name) ? name : (name.split(/\s+/)[0] ?? '');
}

/**
 * First sentence to say on the phone: the one from their script, otherwise a simple sentence based on where things
 * stand
 */
export function opening(lead: LeadDetail): string {
  const script = lead.texts.find((text) => text.kind === 'call_script');
  const opener = script && parseCallScript(script.body)?.find(({ id }) => id === 'opener');
  if (opener?.lines[0]) return opener.lines[0];
  const [name, first] = [leadName(lead), firstName(lead)];
  const who = first && ` ${first}`;
  if (lead.role === 'a_appeler')
    return tr(
      (leadKind(lead.activity) ?? usualKind()).opening ??
        'Bonjour, je suis bien chez {name} ? Vous avez deux minutes ?',
      { name },
    );
  const own = moduleOpening(lead, who);
  if (own) return own;
  if (lead.role === 'interesse')
    return tr('Bonjour{who}, on s’est parlé il y a peu. Je vous montre en dix minutes ?', { who });
  return tr('Bonjour{who}, je vous rappelle au sujet de {name}. C’est un bon moment ?', {
    who,
    name,
  });
}

/* ---- Days ---------------------------------------------------------------------------------------------------------- */
/** Days between today and this date: 0 today, -1 yesterday */
export const dayDiff = (iso: string, from = now.value): number => daysBetween(from, new Date(iso));

/** “1er janvier” in French, and the day never gets separated from its month at a line end */
function dateText(iso: string, options: Intl.DateTimeFormatOptions): string {
  const text = fmt.date(iso, options);
  return currentLocale() === 'fr'
    ? text.replace(/\b1(?= \p{L})/u, '1er').replace(/(\d(?:er)?) (?=\p{L})/u, '$1\u00a0')
    : text;
}

/** “10 h”, “14 h 30”, nothing at exactly midnight (day without a time) */
export function hourOf(iso: string): string {
  const date = new Date(iso);
  const [hours, minutes] = [date.getHours(), date.getMinutes()];
  if (!hours && !minutes) return '';
  if (currentLocale() !== 'fr') return fmt.time(iso);
  return `${hours}\u00a0h${minutes ? `\u00a0${String(minutes).padStart(2, '0')}` : ''}`;
}

const NEAR: Record<number, string> = {
  [-1]: tr('hier'),
  0: tr('aujourd’hui'),
  1: tr('demain'),
};

/** Inside a sentence: “tomorrow”, “Monday 28 December” */
export function dayInText(iso: string): string {
  const near = NEAR[dayDiff(iso)];
  if (near) return near;
  const sameYear = new Date(iso).getFullYear() === now.value.getFullYear();
  return dateText(
    iso,
    // Far in the past: the year matters more than the day of the week
    sameYear || Math.abs(dayDiff(iso)) < 60
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : { day: 'numeric', month: 'long', year: 'numeric' },
  );
}
/** On its own, at the head of a group or bubble: “Tomorrow”, “Monday 28 December” */
export const dayTitle = (iso: string): string => capitalize(dayInText(iso));

/** “tomorrow at 10 h” */
export function momentInText(iso: string): string {
  const hour = hourOf(iso);
  return hour ? tr('{day} à {hour}', { day: dayInText(iso), hour }) : dayInText(iso);
}

/** “3 days ago”, “yesterday”, “this morning” */
export function ago(iso: string): string {
  const days = -dayDiff(iso);
  if (days <= 0) return new Date(iso).getHours() < 12 ? tr('ce matin') : tr('aujourd’hui');
  if (days === 1) return tr('hier');
  if (days < 14) return tr('il y a {days} jours', { days });
  if (days < 60) return tr('il y a {weeks} semaines', { weeks: Math.round(days / 7) });
  return tr('il y a {months} mois', { months: Math.round(days / 30) });
}

/* ---- What's waiting ------------------------------------------------------------------------------------------------ */
export interface NextUp {
  todo: Todo;
  /** Something else to do next: calling them back and writing to them often go together */
  also: Todo | null;
}
/** Group the line is in: its title already says the action or the day */
export type RowGroup = DueKind | 'new';

/** The first thing to do with them, and the next one if there is one; in a group, what put them there goes first */
export function nextUp(lead: LeadSummary, group?: RowGroup): NextUp | null {
  const todos = todosOf(lead, now.value);
  // Without a number, we can only write to them
  const doable = lead.phone ? todos : todos.filter(({ kind }) => kind !== 'call');
  const first = group === 'approve' ? 'email' : group;
  const [todo, also] = (doable.length ? doable : todos).sort(
    (a, b) =>
      Number(b.kind === first) - Number(a.kind === first) ||
      Number(b.kind === 'reply') - Number(a.kind === 'reply') ||
      (a.at ?? '').localeCompare(b.at ?? ''),
  );
  return todo ? { todo, also: also ?? null } : null;
}

export const isLate = (todo: Todo): boolean => !!todo.at && dayDiff(todo.at) < 0;
/** The time has passed: an appointment already started, or already over */
export const isPast = (at: string): boolean => Date.parse(at) <= now.value.getTime();

/** “Yesterday”, “27 Dec.”: a past day, as short as possible */
export const shortDay = (iso: string): string =>
  capitalize(NEAR[dayDiff(iso)] ?? dateText(iso, { day: 'numeric', month: 'short' }));

/** Right column of a line: “10 h”, “Monday”, “2 days late” */
export function shortWhen({ at }: Todo): string {
  if (!at) return '';
  const diff = dayDiff(at);
  if (diff < 0) return diff === -1 ? tr('Hier') : tr('{days} j de retard', { days: -diff });
  if (diff === 0) return hourOf(at) || tr('Aujourd’hui');
  if (diff === 1) return tr('Demain');
  return capitalize(
    dateText(at, diff < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }),
  );
}

/** “Tomorrow, 10 h”, “Wednesday, 10 h”, “2 days late” */
export function dayAndHour(todo: Todo): string {
  if (!todo.at) return capitalize(tr('dès que possible'));
  const diff = dayDiff(todo.at);
  const day = diff === 0 ? tr('Aujourd’hui') : shortWhen(todo);
  return [day, diff >= 0 && diff < 7 ? hourOf(todo.at) : ''].filter(Boolean).join(', ');
}

/**
 * The call and the email planned with them, each with its date, the one for the open tab first. Empty if nothing is
 * dated: the sentence is enough.
 */
export function datesOf(lead: LeadSummary, group?: RowGroup): Todo[] {
  const todos = todosOf(lead, now.value).filter(({ kind }) => kind !== 'reply');
  if (!todos.some(({ at }) => at)) return [];
  return todos.sort(
    (a, b) =>
      Number(b.kind === group) - Number(a.kind === group) || (a.at ?? '').localeCompare(b.at ?? ''),
  );
}

/** “Call back”, “Write to them”, “Reply to them” */
export function verbOf(todo: Todo, lead: Pick<LeadSummary, 'role' | 'phone'>): string {
  if (todo.kind === 'meeting')
    return isPast(todo.at) ? tr('Dire comment s’est passé le rendez-vous') : tr('Rendez-vous');
  if (todo.kind === 'reply') return tr('Lui répondre');
  if (todo.kind === 'silent') return tr('Sans nouvelles depuis {days} jours', { days: todo.days });
  if (todo.kind === 'email') return tr('Lui écrire');
  if (!lead.phone) return tr('Trouver son numéro');
  return lead.role === 'a_appeler' ? tr('Appeler') : tr('Rappeler');
}

/**
 * Second line of a client in a list: their words if they wrote, otherwise what to do or remember. `dated`: the planned
 * call and email are written just below.
 */
export function lineOf(
  lead: LeadSummary,
  group?: RowGroup,
  dated = false,
): { text: string; said: boolean } {
  if (lead.jobState === 'queued' || lead.jobState === 'running')
    return { text: tr('Lecture de son site…'), said: false };
  // “Call back” can already be read in the “To call” title
  const withVerb = !group;
  const next = nextUp(lead, group);
  if (next?.todo.kind === 'reply')
    return { text: lead.replyExcerpt || tr('A répondu à ton e-mail'), said: true };
  const about = richTextExcerpt(lead.lastNote ?? '') || factsOf(lead);
  if (!next || dated || (!withVerb && !next.also && next.todo.kind !== 'silent'))
    return { text: about, said: false };
  const verb = verbOf(next.todo, lead);
  // “Call back after their board meeting” doesn't need a second “Call back”
  if (!next.also && about.toLowerCase().startsWith(verb.toLowerCase()))
    return { text: about, said: false };
  const what = next.also
    ? tr('{first}, puis {then}', { first: verb, then: verbOf(next.also, lead).toLowerCase() })
    : verb;
  return { text: about ? `${what}. ${about}` : what, said: false };
}

/* ---- Suggested dates for a callback or an email ---------------------------------------------------------------------- */
export interface Slot {
  label: string;
  /** Value of a `datetime-local` field */
  at: string;
}
/** Four dates said as on the phone, never a weekend: “Tomorrow”, “Wednesday”, “In a week” */
export function slots(from = new Date()): Slot[] {
  const name = (at: string) =>
    dayDiff(at, from) === 1 ? tr('Demain') : capitalize(dateText(at, { weekday: 'long' }));
  const [soon, next] = [workday(1, undefined, from), workday(3, undefined, from)];
  return [
    { label: name(soon), at: soon },
    { label: name(next), at: next },
    { label: tr('Dans une semaine'), at: workday(5, undefined, from) },
    { label: tr('Dans un mois'), at: workday(21, undefined, from) },
  ];
}

/** Checkbox under a note, when no module says what the AI does with it */
export const AI_MAY_READ = tr('L’IA peut lire cette note');
