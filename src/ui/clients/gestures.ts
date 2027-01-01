/**
 * The actions on a client, the same everywhere: list, conversation, stages, table and sentences typed in the search.
 * Each one can be undone.
 */
import { useRouter } from 'vue-router';

import { addStatus, statusesOf } from '../../shared/statuses';
import { STATUS_NOTE_MAX } from '../../shared/status-notes';
import { tr } from '../../shared/i18n';
import type { LeadDetail, LeadSummary } from '../../shared/types';
import type { Sale } from '../../shared/sales';
import { api, errorMessage } from '../api';
import { ask, askWithChoice, confirmAction, toast } from '../feedback';
import { fromLocalInput } from '../format';
import {
  doNotContact,
  leadName,
  setLeadStatus,
  toastUndo,
  undoOf,
  upsertLead,
  type Undo,
  type Undoable,
} from '../leads';
import { afterRefusal } from '../modules/registry';
import { AI_MAY_READ } from './words';
import { moveTo, type Step } from '../pipeline';
import { roleOfKey, statuses, statusLabel } from '../statuses';
import { refreshSummary } from '../summary';
import { momentInText } from './words';

export type Planned = 'call' | 'email';

const dateOf = (kind: Planned, at: string | null) =>
  kind === 'call' ? { nextActionAt: at } : { emailDueAt: at };

async function patch(id: number, body: object): Promise<Undoable> {
  const detail = await api.patch<Undoable>(`/leads/${id}`, body);
  upsertLead(detail);
  void refreshSummary();
  return detail;
}

/** Plan, move or remove (`at` null) a callback or an e-mail */
export async function plan(
  lead: LeadSummary,
  kind: Planned,
  at: string | null,
): Promise<LeadDetail | null> {
  const before = kind === 'call' ? lead.nextActionAt : lead.emailDueAt;
  // A chosen date replaces the automatic retry after “No answer”
  const agreed =
    kind === 'call' && at && lead.role === 'pas_de_reponse'
      ? { status: 'rappeler', exact: true }
      : {};
  try {
    const detail = await patch(lead.id, { ...dateOf(kind, at), ...agreed });
    const message = !at
      ? kind === 'call'
        ? tr('Appel retiré')
        : tr('E-mail retiré')
      : kind === 'call'
        ? tr('Appel prévu {when}', { when: momentInText(at) })
        : tr('E-mail prévu {when}', { when: momentInText(at) });
    if (detail.undoId) toastUndo(message, detail);
    else
      toast(message, 'ok', undefined, {
        label: tr('Annuler'),
        run: () => void putBack(lead.id, kind, before),
      });
    return detail;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    return null;
  }
}
async function putBack(id: number, kind: Planned, at: string | null): Promise<void> {
  try {
    await patch(id, dateOf(kind, at));
    toast(tr('C’est annulé'));
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

/** They received the link, or didn't after all. Their stage doesn't move: interested or not, they stay so. */
export async function setLinkSent(lead: LeadSummary, linkSent: boolean): Promise<void> {
  const name = leadName(lead);
  // “Undo” restores the previous date, not today's
  const before = lead.linkSentAt ?? false;
  try {
    await patch(lead.id, { linkSent });
    toast(
      linkSent
        ? tr('Lien envoyé à {name}', { name })
        : tr('{name} n’a pas encore le lien', { name }),
      'ok',
      undefined,
      {
        label: tr('Annuler'),
        run: () =>
          void patch(lead.id, { linkSent: before }).then(
            () => toast(tr('C’est annulé')),
            (error: unknown) => toast(errorMessage(error), 'danger'),
          ),
      },
    );
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

/** Date asked before switching to a “to call back” status. `ok` false: cancelled, nothing changes. */
export async function askCallbackDate(
  status: string,
  count = 1,
): Promise<{ ok: boolean; at?: string }> {
  if (roleOfKey(status) !== 'rappeler') return { ok: true };
  const value = await ask({
    title: tr('Quand {count:le|les} rappeler ?', { count }),
    message: tr('Tu {count:le|les} retrouveras dans « À faire » ce jour-là.', { count }),
    confirmLabel: tr('Prévoir le rappel'),
    dateTime: { label: tr('Rappeler le') },
  });
  const at = value ? fromLocalInput(value) : null;
  return at ? { ok: true, at } : { ok: false };
}

/** Someone interested stays so when we have to call them back: only the date changes */
function statusMessage(lead: LeadSummary, wanted: string): string {
  if (lead.alsoStatuses.length)
    return tr('{name} : {statuses}', {
      name: leadName(lead),
      statuses: statusesOf(lead).map(statusLabel).join(', '),
    });
  if (lead.status === wanted || !lead.nextActionAt)
    return tr('{name} passe à « {step} »', {
      name: leadName(lead),
      step: statusLabel(lead.status),
    });
  return tr('Appel prévu {when}. {name} reste « {step} ».', {
    when: momentInText(lead.nextActionAt),
    name: leadName(lead),
    step: statusLabel(lead.status),
  });
}

/** `status`: admin status that mimics “Do not contact”, set after adding to the list */
export async function blockLead(
  id: number,
  reason: string,
  status?: string,
): Promise<{ detail: LeadDetail; undo: Undo[] }> {
  const detail = await doNotContact(id, reason);
  if (!status || detail.status === status) return { detail, undo: undoOf(detail) };
  const labelled = await setLeadStatus(id, status);
  return { detail: labelled, undo: [...undoOf(detail), ...undoOf(labelled)] };
}

/** Never call or write to them again: their address, number and site join the list */
export async function forget(lead: LeadSummary, status?: string): Promise<boolean> {
  const reason = await ask({
    title: tr('Ne plus contacter {name} ?', { name: leadName(lead) }),
    message: tr(
      'Son e-mail, son domaine, son téléphone et son SIRET rejoignent la liste. Il ne pourra plus être importé ni contacté.',
    ),
    input: { label: tr('Raison'), value: tr('Ne souhaite pas être recontacté') },
    confirmLabel: tr('Ne plus contacter'),
    danger: true,
  });
  if (reason === null) return false;
  try {
    const { detail, undo } = await blockLead(lead.id, reason, status);
    toastUndo(tr('{name} est dans « Ne plus contacter »', { name: leadName(lead) }), undo);
    await afterRefusal(detail, tr('Ne plus contacter'));
    return true;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    return false;
  }
}

/** Actions that can lead elsewhere: call in a component's `setup` */
export function useGestures() {
  const router = useRouter();

  /** A new client: what they bought is still fresh */
  async function offerSale(lead: LeadDetail): Promise<void> {
    try {
      const sales = await api.get<Sale[]>(`/sales?leadId=${lead.id}`);
      if (sales.length) return;
    } catch {
      return;
    }
    const ok = await confirmAction({
      title: tr('Bravo ! Tu notes la vente ?'),
      message: tr('Ce que {name} a acheté et à quel prix. Tu pourras aussi le faire plus tard.', {
        name: leadName(lead),
      }),
      confirmLabel: tr('Noter la vente'),
      cancelLabel: tr('Plus tard'),
    });
    if (ok) await router.push({ path: `/clients/${lead.id}/sales`, query: { new: '1' } });
  }

  /**
   * `status`: key of an admin status; `exact`: deliberate step back, without noting anything; `add`: checked alongside
   * the others, without replacing them
   */
  async function setStatus(
    lead: LeadSummary,
    status: string,
    { exact = false, add = false } = {},
  ): Promise<boolean> {
    if (status === lead.status) return false;
    const role = roleOfKey(status);
    if (role === 'ne_plus_contacter') return forget(lead, status);
    const callback = exact ? { ok: true } : await askCallbackDate(status);
    if (!callback.ok) return false;
    const refused = role === 'pas_interesse';
    const before = statusesOf(lead);
    // Nothing goes away: it's one more status
    const beside = add && before.every((key) => addStatus(before, status, roleOfKey).includes(key));
    const answer = await askWithChoice({
      title: refused
        ? tr('Pourquoi il a dit non ?')
        : beside
          ? tr('Ajouter « {status} »', { status: statusLabel(status) })
          : tr('Passer à « {status} »', { status: statusLabel(status) }),
      input: {
        label: tr('Note liée au statut (facultative)'),
        value: '',
        maxLength: STATUS_NOTE_MAX,
      },
      checkbox: { label: AI_MAY_READ, checked: true },
      confirmLabel: beside ? tr('Ajouter') : tr('Changer le statut'),
    });
    if (!answer) return false;
    const note = answer.value.trim();
    try {
      const detail = await setLeadStatus(lead.id, status, {
        nextActionAt: callback.at,
        exact,
        add,
        statusNote: note ? { note, includeInAi: answer.checked } : undefined,
      });
      toastUndo(statusMessage(detail, status), detail);
      if (role === 'pas_interesse') await afterRefusal(detail, statusLabel(status));
      else if (role === 'converti') await offerSale(detail);
      return true;
    } catch (error) {
      toast(errorMessage(error), 'danger');
      return false;
    }
  }

  /** Check or uncheck one of their statuses: they can have several */
  async function toggleStatus(lead: LeadSummary, status: string): Promise<void> {
    const current = statusesOf(lead);
    if (!current.includes(status)) {
      await setStatus(lead, status, { add: true });
      return;
    }
    // The only one they have: there must always be one
    if (current.length === 1) return;
    try {
      const detail = await patch(lead.id, { removeStatus: status });
      toastUndo(tr('« {status} » retiré', { status: statusLabel(status) }), detail);
    } catch (error) {
      toast(errorMessage(error), 'danger');
    }
  }

  /**
   * They never replied: stop waiting. They move to “Not interested”, with the reason; if already there, nothing else
   * changes.
   */
  async function closeFile(lead: LeadSummary): Promise<void> {
    const status = statuses.value.find(({ role }) => role === 'pas_interesse')?.key;
    const refused = lead.role === 'pas_interesse' || !status;
    const answer = await askWithChoice({
      title: tr('Fermer le dossier de {name} ?', { name: leadName(lead) }),
      message: refused
        ? tr('Il ne remontera plus dans « Sans nouvelles ».')
        : tr('Il passe à « {status} » et ne remontera plus.', { status: statusLabel(status) }),
      input: {
        label: tr('Pourquoi (facultatif)'),
        value: refused ? '' : tr('Jamais répondu à mon e-mail'),
        maxLength: STATUS_NOTE_MAX,
      },
      checkbox: { label: AI_MAY_READ, checked: true },
      confirmLabel: tr('Fermer le dossier'),
    });
    if (!answer) return;
    const note = answer.value.trim();
    try {
      const detail = refused
        ? await patch(lead.id, { stopWaiting: true })
        : await setLeadStatus(lead.id, status, {
            add: true,
            statusNote: note ? { note, includeInAi: answer.checked } : undefined,
          });
      toastUndo(tr('Dossier de {name} fermé', { name: leadName(lead) }), detail);
    } catch (error) {
      toast(errorMessage(error), 'danger');
    }
  }

  /** Change stage. “call”: they move to “Contacted” thanks to a call, whose outcome still has to be logged. */
  async function setStep(lead: LeadSummary, step: Step): Promise<'call' | 'moved' | 'same'> {
    if (step.statuses.includes(lead.status)) return 'same';
    const move = moveTo(lead, step);
    if (move.log) return 'call';
    return (await setStatus(lead, move.status, { exact: move.exact })) ? 'moved' : 'same';
  }

  return { toggleStatus, closeFile, setStep, offerSale };
}
