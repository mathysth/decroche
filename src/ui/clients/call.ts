/**
 * Les appels : ce qu'on note pendant qu'on parle, puis la suite en deux gestes. Un formulaire par client : si
 * quelqu'un rappelle pendant qu'on en note un autre, les deux restent ouverts. Rien ne se perd en changeant de page ou en
 * fermant l'onglet (voir kept.ts).
 */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import type { CallOutcome, LeadSummary } from '../../shared/types';
import { api } from '../api';
import { confirmAction } from '../feedback';
import { fromLocalInput } from '../format';
import { kept } from '../kept';
import { leadName, leads, toastUndo, upsertLead, type Undoable } from '../leads';
import { afterRefusal } from '../modules/registry';
import { refreshSummary } from '../summary';
import { todayAt, workday } from './dates-in-text';
import { now } from './inbox';
import type { Phone } from './phones';
import { momentInText } from './words';

/** « Ne plus contacter » n'est pas l'issue d'un appel pour le serveur : il rejoint la liste */
export type Outcome = CallOutcome | 'ne_plus_contacter';
export const OUTCOMES: { key: Outcome; label: string; rare?: boolean }[] = [
  { key: 'pas_de_reponse', label: tr('Pas de réponse') },
  { key: 'rappeler', label: tr('À rappeler') },
  { key: 'interesse', label: tr('Intéressé') },
  { key: 'pas_interesse', label: tr('Pas intéressé') },
  { key: 'autre', label: tr('Autre'), rare: true },
  { key: 'ne_plus_contacter', label: tr('Ne plus contacter'), rare: true },
];

interface Plan {
  /** Le rappeler, et quand (valeur d'un champ `datetime-local`) */
  again: boolean;
  at: string;
  /** Lui écrire aussi, et quand : les deux vont souvent ensemble */
  email: boolean;
  emailAt: string;
}
export interface CallForm extends Plan {
  leadId: number;
  /** Null tant qu'on n'a pas appelé : le numéro attend sous les yeux */
  startedAt: number | null;
  /** Numéro composé, lisible */
  phone: string;
  note: string;
  includeInAi: boolean;
  outcome: Outcome | '';
  /** Réglé à la main : changer d'issue n'y touche plus */
  mine: (keyof Plan)[];
}
const emptyForm = (leadId: number): CallForm => ({
  leadId,
  startedAt: null,
  phone: '',
  note: '',
  includeInAi: true,
  outcome: '',
  again: false,
  at: workday(1),
  email: false,
  emailAt: todayAt(18),
  mine: [],
});

/** Quelque chose est écrit ou choisi : on le demande avant de le jeter */
const isWritten = (form: CallForm) => !!form.note.trim() || !!form.outcome;
/** On a appelé, ou commencé à noter : il reste à l'enregistrer */
export const isToNote = (form: CallForm) => !!form.startedAt || isWritten(form);

const HOUR = 3_600_000;
const forms = kept<CallForm[]>('calls', (value) =>
  (Array.isArray(value) ? (value as Partial<CallForm>[]) : []).flatMap((saved) => {
    if (typeof saved?.leadId !== 'number') return [];
    const form: CallForm = { ...emptyForm(saved.leadId), ...saved };
    // Un appel d'un autre jour n'est plus en cours, et ses dates proposées sont passées
    if (Date.now() - (form.startedAt ?? 0) > 16 * HOUR) form.startedAt = null;
    if (fromLocalInput(form.at)! < new Date().toISOString())
      Object.assign(form, emptyForm(form.leadId), {
        note: form.note,
        includeInAi: form.includeInAi,
        startedAt: form.startedAt,
      });
    return isToNote(form) ? [form] : [];
  }),
);
export const callWith = (leadId: number): CallForm | null =>
  forms.value.find((form) => form.leadId === leadId) ?? null;
/** Les appels qu'il reste à noter, le dernier commencé d'abord */
export const toNote = computed(() => forms.value.filter(isToNote).reverse());

/** Dans la liste : au téléphone avec lui, ou un appel reste à noter */
export function callState(leadId: number): 'live' | 'note' | null {
  const form = callWith(leadId);
  if (!form || !isToNote(form)) return null;
  return form.startedAt && now.value.getTime() - form.startedAt < 2 * HOUR ? 'live' : 'note';
}

/** Clos : ni rappel ni e-mail à prévoir */
export const isOver = (outcome: Outcome | '') =>
  outcome === 'pas_interesse' || outcome === 'ne_plus_contacter';
/** « À rappeler » sans date n'a pas de sens, et sans réponse on réessaie toujours */
export const isAgainForced = (outcome: Outcome | '') =>
  outcome === 'rappeler' || outcome === 'pas_de_reponse';
/** Une issue, et une date pour chaque suite allumée */
export const canSave = (form: CallForm) =>
  !!form.outcome &&
  (isOver(form.outcome) || ((!form.again || !!form.at) && (!form.email || !!form.emailAt)));

/** L'issue choisie propose la suite la plus courante ; ce qu'on a réglé soi-même ne bouge pas */
export function choose(form: CallForm, outcome: Outcome): void {
  if (form.outcome === outcome) return;
  const interested = outcome === 'interesse';
  const proposed: Plan = {
    again: isAgainForced(outcome) || interested,
    at:
      outcome === 'pas_de_reponse'
        ? // Pas joint le matin : on propose l'après-midi, et l'inverse
          workday(1, new Date().getHours() < 13 ? '14:30' : '10:00')
        : workday(interested ? 3 : 1),
    email: interested,
    emailAt: todayAt(18),
  };
  const set = new Set(form.mine.filter((key) => form[key]));
  form.outcome = outcome;
  form.again = isAgainForced(outcome) || (set.has('again') ? form.again : proposed.again);
  if (!set.has('at')) form.at = proposed.at;
  if (!set.has('email')) form.email = proposed.email;
  if (!set.has('emailAt')) form.emailAt = proposed.emailAt;
}
export function setPlan<Key extends keyof Plan>(form: CallForm, key: Key, value: Plan[Key]): void {
  Object.assign(form, { [key]: value });
  if (!form.mine.includes(key)) form.mine.push(key);
}

function put(form: CallForm): void {
  // Un formulaire ouvert sans rien dedans ne compte pas : il se referme quand on passe à quelqu'un d'autre
  forms.value = [
    ...forms.value.filter((other) => other.leadId !== form.leadId && isToNote(other)),
    form,
  ];
}
export function dropCall(leadId: number): void {
  forms.value = forms.value.filter((form) => form.leadId !== leadId);
}

/** Ouvre l'appel avec ce client ; avec un numéro, le chronomètre part */
export function startCall(lead: Pick<LeadSummary, 'id'>, phone: Phone | null = null): void {
  if (!callWith(lead.id)) put(emptyForm(lead.id));
  const form = callWith(lead.id)!;
  if (!phone) return;
  form.phone = phone.label;
  form.startedAt ??= Date.now();
}

/** Ferme l'appel sans l'enregistrer. Faux : quelque chose était écrit, et on préfère y revenir. */
export async function leaveCall(leadId: number): Promise<boolean> {
  const form = callWith(leadId);
  const lead = leads.value.find(({ id }) => id === leadId);
  if (form && lead && isWritten(form)) {
    const leave = await confirmAction({
      title: tr('L’appel avec {name} n’est pas noté', { name: leadName(lead) }),
      message: tr('Si tu continues, ce que tu as écrit est perdu.'),
      confirmLabel: tr('Continuer sans noter'),
      cancelLabel: tr('Revenir à l’appel'),
      danger: true,
    });
    if (!leave) return false;
  }
  dropCall(leadId);
  return true;
}

/** Les derniers appels enregistrés : en annuler un rouvre ce qu'on avait écrit, il reste à choisir la bonne issue */
const saved = new Map<number, CallForm>();
export function reopenCall(leadId: number): void {
  const form = saved.get(leadId);
  if (form) put({ ...form, outcome: '', startedAt: null });
}

/**
 * Enregistre l'appel et ce qui suit. Renvoie la fiche à jour, avec de quoi annuler. `undone` : si on l'annule ensuite.
 * `noted` : c'est enregistré, avant une dernière question d'un module.
 */
export async function saveCall(
  lead: LeadSummary,
  form: CallForm,
  { undone, noted }: { undone?: () => void; noted?: () => void } = {},
): Promise<Undoable> {
  const { outcome, note, includeInAi } = form;
  const path = `/leads/${lead.id}`;
  const undo = () => {
    reopenCall(lead.id);
    undone?.();
  };
  let detail: Undoable;
  if (outcome === 'ne_plus_contacter') {
    detail = await api.post<Undoable>(`${path}/do-not-contact`, {
      reason: tr('Ne souhaite pas être recontacté'),
      note: note.trim(),
      includeInAi,
    });
    toastUndo(tr('{name} est dans « Ne plus contacter »', { name: leadName(lead) }), detail, undo);
  } else {
    const over = isOver(outcome);
    const callbackAt = form.again && !over && form.at ? fromLocalInput(form.at) : null;
    const emailAt = form.email && !over && form.emailAt ? fromLocalInput(form.emailAt) : null;
    detail = await api.post<Undoable>(`${path}/calls`, {
      outcome,
      note: note.trim(),
      includeInAi,
      callbackAt,
      emailAt,
    });
    toastUndo(
      callbackAt
        ? tr('Appel noté. Rappel prévu {when}.', { when: momentInText(callbackAt) })
        : tr('Appel noté'),
      detail,
      undo,
    );
  }
  saved.set(lead.id, { ...form });
  upsertLead(detail);
  void refreshSummary();
  noted?.();
  dropCall(lead.id);
  if (isOver(outcome)) await afterRefusal(detail, tr('Pas intéressé (appel)'));
  return detail;
}
