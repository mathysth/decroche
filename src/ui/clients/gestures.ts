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
    kind === 'call' && at && lead.role === 'no_answer' ? { status: 'call_back', exact: true } : {};
  try {
    const detail = await patch(lead.id, { ...dateOf(kind, at), ...agreed });
    const message = !at
      ? kind === 'call'
        ? tr('Call removed')
        : tr('Email removed')
      : kind === 'call'
        ? tr('Call planned for {when}', { when: momentInText(at) })
        : tr('Email planned for {when}', { when: momentInText(at) });
    if (detail.undoId) toastUndo(message, detail);
    else
      toast(message, 'ok', undefined, {
        label: tr('Cancel'),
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
    toast(tr('Undone'));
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
        ? tr('Link sent to {name}', { name })
        : tr('{name} doesn’t have the link yet', { name }),
      'ok',
      undefined,
      {
        label: tr('Cancel'),
        run: () =>
          void patch(lead.id, { linkSent: before }).then(
            () => toast(tr('Undone')),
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
  if (roleOfKey(status) !== 'call_back') return { ok: true };
  const value = await ask({
    title: tr('When do you want to call {count:them|them} back?', { count }),
    message: tr('You’ll find {count:them|them} in “To do” that day.', { count }),
    confirmLabel: tr('Plan the callback'),
    dateTime: { label: tr('Call back on') },
  });
  const at = value ? fromLocalInput(value) : null;
  return at ? { ok: true, at } : { ok: false };
}

/** Someone interested stays so when we have to call them back: only the date changes */
function statusMessage(lead: LeadSummary, wanted: string): string {
  if (lead.alsoStatuses.length)
    return tr('{name}: {statuses}', {
      name: leadName(lead),
      statuses: statusesOf(lead).map(statusLabel).join(', '),
    });
  if (lead.status === wanted || !lead.nextActionAt)
    return tr('{name} moves to “{step}”', {
      name: leadName(lead),
      step: statusLabel(lead.status),
    });
  return tr('Call planned for {when}. {name} stays “{step}”.', {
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
    title: tr('Stop contacting {name}?', { name: leadName(lead) }),
    message: tr(
      'Their email, domain, phone and SIRET are added to the list. They can no longer be imported or contacted.',
    ),
    input: { label: tr('Reason'), value: tr('Doesn’t want to be contacted again') },
    confirmLabel: tr('Do not contact'),
    danger: true,
  });
  if (reason === null) return false;
  try {
    const { detail, undo } = await blockLead(lead.id, reason, status);
    toastUndo(tr('{name} is on “Do not contact”', { name: leadName(lead) }), undo);
    await afterRefusal(detail, tr('Do not contact'));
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
      title: tr('Well done! Log the sale?'),
      message: tr('What {name} bought and for how much. You can also do it later.', {
        name: leadName(lead),
      }),
      confirmLabel: tr('Record the sale'),
      cancelLabel: tr('Later'),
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
    if (role === 'do_not_contact') return forget(lead, status);
    const callback = exact ? { ok: true } : await askCallbackDate(status);
    if (!callback.ok) return false;
    const refused = role === 'not_interested';
    const before = statusesOf(lead);
    // Nothing goes away: it's one more status
    const beside = add && before.every((key) => addStatus(before, status, roleOfKey).includes(key));
    const answer = await askWithChoice({
      title: refused
        ? tr('Why did they say no?')
        : beside
          ? tr('Add “{status}”', { status: statusLabel(status) })
          : tr('Move to “{status}”', { status: statusLabel(status) }),
      input: {
        label: tr('Status note (optional)'),
        value: '',
        maxLength: STATUS_NOTE_MAX,
      },
      checkbox: { label: AI_MAY_READ, checked: true },
      confirmLabel: beside ? tr('Add') : tr('Change status'),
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
      if (role === 'not_interested') await afterRefusal(detail, statusLabel(status));
      else if (role === 'converted') await offerSale(detail);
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
      toastUndo(tr('“{status}” removed', { status: statusLabel(status) }), detail);
    } catch (error) {
      toast(errorMessage(error), 'danger');
    }
  }

  /**
   * They never replied: stop waiting. They move to “Not interested”, with the reason; if already there, nothing else
   * changes.
   */
  async function closeFile(lead: LeadSummary): Promise<void> {
    const status = statuses.value.find(({ role }) => role === 'not_interested')?.key;
    const refused = lead.role === 'not_interested' || !status;
    const answer = await askWithChoice({
      title: tr('Close the file of {name}?', { name: leadName(lead) }),
      message: refused
        ? tr('They will no longer come up in “No news”.')
        : tr('They move to “{status}” and no longer come up.', { status: statusLabel(status) }),
      input: {
        label: tr('Why (optional)'),
        value: refused ? '' : tr('Never answered my email'),
        maxLength: STATUS_NOTE_MAX,
      },
      checkbox: { label: AI_MAY_READ, checked: true },
      confirmLabel: tr('Close the file'),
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
      toastUndo(tr('File of {name} closed', { name: leadName(lead) }), detail);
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
