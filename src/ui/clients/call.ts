/**
 * Calls: what you note while talking, then what's next in two gestures. One form per client: if someone calls back
 * while you're logging another, both stay open. Nothing is lost when changing page or closing the tab (see kept.ts).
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

/** For the server, “Do not contact” isn't a call outcome: it joins the list */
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
  /** Call them back, and when (value of a `datetime-local` field) */
  again: boolean;
  at: string;
  /** Write to them too, and when: the two often go together */
  email: boolean;
  emailAt: string;
}
export interface CallForm extends Plan {
  leadId: number;
  /** Null until called: the number waits in plain sight */
  startedAt: number | null;
  /** Dialed number, readable */
  phone: string;
  note: string;
  includeInAi: boolean;
  outcome: Outcome | '';
  /** Set by hand: changing the outcome no longer touches it */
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

/** Something is typed or chosen: ask before throwing it away */
const isWritten = (form: CallForm) => !!form.note.trim() || !!form.outcome;
/** We called, or started noting: it still has to be saved */
export const isToNote = (form: CallForm) => !!form.startedAt || isWritten(form);

const HOUR = 3_600_000;
const forms = kept<CallForm[]>('calls', (value) =>
  (Array.isArray(value) ? (value as Partial<CallForm>[]) : []).flatMap((saved) => {
    if (typeof saved?.leadId !== 'number') return [];
    const form: CallForm = { ...emptyForm(saved.leadId), ...saved };
    // A call from another day is no longer in progress, and its suggested dates are past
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
/** Calls still to be logged, the most recently started first */
export const toNote = computed(() => forms.value.filter(isToNote).reverse());

/** In the list: on the phone with them, or a call still has to be logged */
export function callState(leadId: number): 'live' | 'note' | null {
  const form = callWith(leadId);
  if (!form || !isToNote(form)) return null;
  return form.startedAt && now.value.getTime() - form.startedAt < 2 * HOUR ? 'live' : 'note';
}

/** Closed: no callback or e-mail to plan */
export const isOver = (outcome: Outcome | '') =>
  outcome === 'pas_interesse' || outcome === 'ne_plus_contacter';
/** “To call back” without a date makes no sense, and with no answer we always try again */
export const isAgainForced = (outcome: Outcome | '') =>
  outcome === 'rappeler' || outcome === 'pas_de_reponse';
/** An outcome, and a date for each next step that is on */
export const canSave = (form: CallForm) =>
  !!form.outcome &&
  (isOver(form.outcome) || ((!form.again || !!form.at) && (!form.email || !!form.emailAt)));

/** The chosen outcome suggests the most common next step; what you set yourself doesn't move */
export function choose(form: CallForm, outcome: Outcome): void {
  if (form.outcome === outcome) return;
  const interested = outcome === 'interesse';
  const proposed: Plan = {
    again: isAgainForced(outcome) || interested,
    at:
      outcome === 'pas_de_reponse'
        ? // Not reached in the morning: suggest the afternoon, and vice versa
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
  // A form open with nothing in it doesn't count: it closes when you move to someone else
  forms.value = [
    ...forms.value.filter((other) => other.leadId !== form.leadId && isToNote(other)),
    form,
  ];
}
export function dropCall(leadId: number): void {
  forms.value = forms.value.filter((form) => form.leadId !== leadId);
}

/** Opens the call with this client; with a number, the timer starts */
export function startCall(lead: Pick<LeadSummary, 'id'>, phone: Phone | null = null): void {
  if (!callWith(lead.id)) put(emptyForm(lead.id));
  const form = callWith(lead.id)!;
  if (!phone) return;
  form.phone = phone.label;
  form.startedAt ??= Date.now();
}

/** Closes the call without saving it. False: something was typed, and we'd rather go back to it. */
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

/** The last saved calls: undoing one reopens what had been typed, only the right outcome remains to be chosen */
const saved = new Map<number, CallForm>();
export function reopenCall(leadId: number): void {
  const form = saved.get(leadId);
  if (form) put({ ...form, outcome: '', startedAt: null });
}

/**
 * Saves the call and what follows. Returns the updated record, with what's needed to undo. `undone`: if it is undone
 * afterwards. `noted`: it is saved, before a last question from a module.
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
