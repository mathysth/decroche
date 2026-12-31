/**
 * Comment on parle d'un client et du temps dans la boîte : « Lyon, lieu de 300 places », « Demain », « 2 j de
 * retard ». Des mots de tous les jours, jamais « 23/12/2026 10:00 ».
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

/** « Lyon, lieu de 300 places » ; sans fiche, ce qu'on a pour le reconnaître */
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

/** « Anne, 06 12 34 56 78 » quand on sait à qui est ce numéro ou cette adresse */
export function withName(lead: Pick<LeadSummary, 'contactNames'>, contact: string): string {
  const name = contactNameOf(lead, contact);
  return name ? tr('{name}, {contact}', { name, contact }) : contact;
}

/** Ses coordonnées, à coller ailleurs : une par ligne */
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

/** « Camille » pour « Camille Durand » ; « M. Durand » reste entier ; rien si on ne sait pas à qui on parle */
export function firstName(lead: Pick<LeadSummary, 'contactName'>): string {
  const name = lead.contactName?.trim() ?? '';
  return /^(?:mr?s?|mme|mlle|dr|me)\b\.?/i.test(name) ? name : (name.split(/\s+/)[0] ?? '');
}

/** Première phrase à dire au téléphone : celle de son script, sinon une phrase simple selon où on en est */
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

/* ---- Jours --------------------------------------------------------------------------------------------------------- */
/** Jours entre aujourd'hui et cette date : 0 aujourd'hui, -1 hier */
export const dayDiff = (iso: string, from = now.value): number => daysBetween(from, new Date(iso));

/** « 1er janvier » en français, et le jour ne quitte jamais son mois en fin de ligne */
function dateText(iso: string, options: Intl.DateTimeFormatOptions): string {
  const text = fmt.date(iso, options);
  return currentLocale() === 'fr'
    ? text.replace(/\b1(?= \p{L})/u, '1er').replace(/(\d(?:er)?) (?=\p{L})/u, '$1\u00a0')
    : text;
}

/** « 10 h », « 14 h 30 », rien à minuit pile (jour sans heure) */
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

/** Dans une phrase : « demain », « lundi 28 décembre » */
export function dayInText(iso: string): string {
  const near = NEAR[dayDiff(iso)];
  if (near) return near;
  const sameYear = new Date(iso).getFullYear() === now.value.getFullYear();
  return dateText(
    iso,
    // Loin dans le passé : l'année compte plus que le jour de la semaine
    sameYear || Math.abs(dayDiff(iso)) < 60
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : { day: 'numeric', month: 'long', year: 'numeric' },
  );
}
/** Seul, en tête de groupe ou de bulle : « Demain », « Lundi 28 décembre » */
export const dayTitle = (iso: string): string => capitalize(dayInText(iso));

/** « demain à 10 h » */
export function momentInText(iso: string): string {
  const hour = hourOf(iso);
  return hour ? tr('{day} à {hour}', { day: dayInText(iso), hour }) : dayInText(iso);
}

/** « il y a 3 jours », « hier », « ce matin » */
export function ago(iso: string): string {
  const days = -dayDiff(iso);
  if (days <= 0) return new Date(iso).getHours() < 12 ? tr('ce matin') : tr('aujourd’hui');
  if (days === 1) return tr('hier');
  if (days < 14) return tr('il y a {days} jours', { days });
  if (days < 60) return tr('il y a {weeks} semaines', { weeks: Math.round(days / 7) });
  return tr('il y a {months} mois', { months: Math.round(days / 30) });
}

/* ---- Ce qui attend ------------------------------------------------------------------------------------------------- */
export interface NextUp {
  todo: Todo;
  /** Autre chose à faire ensuite : le rappeler et lui écrire vont souvent ensemble */
  also: Todo | null;
}
/** Groupe où la ligne se trouve : son titre dit déjà le geste ou le jour */
export type RowGroup = DueKind | 'new';

/** La première chose à faire avec lui, et la suivante s'il y en a une ; dans un groupe, ce qui l'y a mis passe devant */
export function nextUp(lead: LeadSummary, group?: RowGroup): NextUp | null {
  const todos = todosOf(lead, now.value);
  // Sans numéro, on ne peut que lui écrire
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
/** L'heure est passée : un rendez-vous commencé, ou déjà fini */
export const isPast = (at: string): boolean => Date.parse(at) <= now.value.getTime();

/** « Hier », « 27 déc. » : un jour passé, au plus court */
export const shortDay = (iso: string): string =>
  capitalize(NEAR[dayDiff(iso)] ?? dateText(iso, { day: 'numeric', month: 'short' }));

/** Colonne de droite d'une ligne : « 10 h », « Lundi », « 2 j de retard » */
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

/** « Demain, 10 h », « Mercredi, 10 h », « 2 j de retard » */
export function dayAndHour(todo: Todo): string {
  if (!todo.at) return capitalize(tr('dès que possible'));
  const diff = dayDiff(todo.at);
  const day = diff === 0 ? tr('Aujourd’hui') : shortWhen(todo);
  return [day, diff >= 0 && diff < 7 ? hourOf(todo.at) : ''].filter(Boolean).join(', ');
}

/**
 * L'appel et l'e-mail prévus avec lui, chacun avec sa date, celui de l'onglet ouvert d'abord. Vide si rien n'est daté :
 * la phrase suffit.
 */
export function datesOf(lead: LeadSummary, group?: RowGroup): Todo[] {
  const todos = todosOf(lead, now.value).filter(({ kind }) => kind !== 'reply');
  if (!todos.some(({ at }) => at)) return [];
  return todos.sort(
    (a, b) =>
      Number(b.kind === group) - Number(a.kind === group) || (a.at ?? '').localeCompare(b.at ?? ''),
  );
}

/** « Rappeler », « Lui écrire », « Lui répondre » */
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
 * Deuxième ligne d'un client dans une liste : ses mots s'il a écrit, sinon ce qu'il faut faire ou se rappeler. `dated` :
 * l'appel et l'e-mail prévus sont écrits juste en dessous.
 */
export function lineOf(
  lead: LeadSummary,
  group?: RowGroup,
  dated = false,
): { text: string; said: boolean } {
  if (lead.jobState === 'queued' || lead.jobState === 'running')
    return { text: tr('Lecture de son site…'), said: false };
  // « Rappeler » se lit déjà dans le titre « À appeler »
  const withVerb = !group;
  const next = nextUp(lead, group);
  if (next?.todo.kind === 'reply')
    return { text: lead.replyExcerpt || tr('A répondu à ton e-mail'), said: true };
  const about = richTextExcerpt(lead.lastNote ?? '') || factsOf(lead);
  if (!next || dated || (!withVerb && !next.also && next.todo.kind !== 'silent'))
    return { text: about, said: false };
  const verb = verbOf(next.todo, lead);
  // « Rappeler après son conseil » se passe d'un deuxième « Rappeler »
  if (!next.also && about.toLowerCase().startsWith(verb.toLowerCase()))
    return { text: about, said: false };
  const what = next.also
    ? tr('{first}, puis {then}', { first: verb, then: verbOf(next.also, lead).toLowerCase() })
    : verb;
  return { text: about ? `${what}. ${about}` : what, said: false };
}

/* ---- Dates proposées pour un rappel ou un e-mail --------------------------------------------------------------------- */
export interface Slot {
  label: string;
  /** Valeur d'un champ `datetime-local` */
  at: string;
}
/** Quatre dates dites comme au téléphone, jamais un week-end : « Demain », « Mercredi », « Dans une semaine » */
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

/** Case sous une note, quand aucun module ne dit ce que l'IA en fait */
export const AI_MAY_READ = tr('L’IA peut lire cette note');
