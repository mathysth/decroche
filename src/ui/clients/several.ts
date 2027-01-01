/** One action for several clients: the selection, or the whole displayed list */
import { tr, trServer } from '../../shared/i18n';
import type { OutboxReport, OutboxResponse } from '../../shared/outbox';
import type { Product } from '../../shared/sales';
import type { LeadDetail, LeadSummary } from '../../shared/types';
import { api, errorMessage } from '../api';
import { ask, confirmAction, toast } from '../feedback';
import { details, loadLeads, setLeadStatus, undoOf, upsertLead } from '../leads';
import { roleOfKey, statusLabel } from '../statuses';
import { refreshSummary } from '../summary';
import { askCallbackDate, blockLead } from './gestures';
import { clearSelection, forEachSelected, selected, selectedLeads } from './selection';

async function attempt(gesture: () => Promise<void>): Promise<boolean> {
  try {
    await gesture();
    return true;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    return false;
  }
}

/** Followed by someone, or by no one (administrators) */
async function giveTo(ids: number[], userId: number | null): Promise<number> {
  const { changed, leads } = await api.post<{ changed: number; leads: LeadSummary[] }>(
    '/leads/assign',
    { ids, userId },
  );
  for (const lead of leads) upsertLead(lead);
  return changed;
}
export async function assign(
  list: readonly LeadSummary[],
  userId: number | null,
  name: string,
): Promise<boolean> {
  /** Who followed them before: “Undo” returns each to theirs */
  const before = new Map<number | null, number[]>();
  for (const { id, assignedUserId } of list)
    if (assignedUserId !== userId)
      before.set(assignedUserId, [...(before.get(assignedUserId) ?? []), id]);
  return attempt(async () => {
    const count = await giveTo(
      list.map((lead) => lead.id),
      userId,
    );
    toast(
      userId === null
        ? tr('{count:Il n’est plus suivi|Ils ne sont plus suivis} par personne', { count })
        : tr('{count:Il est suivi|Ils sont suivis} par {name}', { count, name }),
      'ok',
      undefined,
      {
        label: tr('Annuler'),
        run: () =>
          void attempt(async () => {
            for (const [owner, ids] of before) await giveTo(ids, owner);
            toast(tr('C’est annulé'));
          }),
      },
    );
  });
}

/** One more status for all; a single callback date, a single reason */
export async function setStatusOfSelected(status: string): Promise<void> {
  const role = roleOfKey(status);
  if (role === 'ne_plus_contacter') return forgetSelected(status);
  const callback = await askCallbackDate(status, selected.value.size);
  if (!callback.ok) return;
  await forEachSelected(
    async (lead) =>
      undoOf(await setLeadStatus(lead.id, status, { nextActionAt: callback.at, add: true })),
    (count) =>
      tr('« {status} » sur {count} {count:client|clients}', {
        count,
        status: statusLabel(status),
      }),
  );
}
/** The link went out by some other means than the app */
export async function linkSentToSelected(linkSent: boolean): Promise<void> {
  const put = (id: number, value: boolean | string) =>
    api.patch<LeadDetail>(`/leads/${id}`, { linkSent: value });
  await forEachSelected(
    async (lead) => {
      const before = lead.linkSentAt ?? false;
      if (!!before === linkSent) return;
      upsertLead(await put(lead.id, linkSent));
      return [() => put(lead.id, before)];
    },
    (count) =>
      linkSent
        ? tr('Lien envoyé à {count} {count:client|clients}', { count })
        : tr('{count} {count:client n’a|clients n’ont} pas encore le lien', { count }),
  );
}
/** `status`: admin status that mimics “Do not contact” */
export async function forgetSelected(status?: string): Promise<void> {
  const reason = await ask({
    title: tr('Ne plus contacter {count} {count:client|clients} ?', { count: selected.value.size }),
    message: tr(
      'Leurs e-mails, domaines, téléphones et SIRET rejoignent la liste. Ils ne pourront plus être importés ni contactés.',
    ),
    input: { label: tr('Raison'), value: tr('Ne souhaite pas être recontacté') },
    confirmLabel: tr('Ne plus contacter'),
    danger: true,
  });
  if (reason === null) return;
  await forEachSelected(
    async (lead) => (await blockLead(lead.id, reason, status)).undo,
    (count) => tr('{count} {count:client est|clients sont} dans « Ne plus contacter »', { count }),
  );
}
export async function tagSelected(tagId: number, label: string): Promise<void> {
  const put = (id: number, tagIds: number[]) =>
    api.put<LeadDetail>(`/leads/${id}/tags`, { tagIds });
  await forEachSelected(
    async ({ id, tagIds }) => {
      if (tagIds.includes(tagId)) return;
      upsertLead(await put(id, [...tagIds, tagId]));
      return [() => put(id, tagIds)];
    },
    (count) => tr('« {label} » sur {count} {count:client|clients}', { label, count }),
  );
}
/** What we plan to sell them. Removing one is done client by client: what had been filled in goes with it. */
export async function sellToSelected({ id: productId, name }: Product): Promise<void> {
  const put = (id: number, productIds: number[]) =>
    api.put<LeadDetail>(`/leads/${id}/sales-plan`, { productIds });
  await forEachSelected(
    async ({ id, salesPlan }) => {
      const before = salesPlan?.productIds ?? [];
      if (before.includes(productId)) return;
      upsertLead(await put(id, [...before, productId]));
      return [() => put(id, before)];
    },
    (count) => tr('« {name} » à vendre à {count} {count:client|clients}', { name, count }),
  );
}
/** An already filled record is redone with what I read: what was corrected by hand isn't kept */
export const confirmRewrite = (count: number): Promise<boolean> =>
  confirmAction({
    title: count > 1 ? tr('Refaire {count} fiches ?', { count }) : tr('Refaire sa fiche ?'),
    message: tr(
      '{count:Elle est refaite|Elles sont refaites} avec ce que je lis sur {count:son site|leurs sites}. Ce que tu y as corrigé à la main est remplacé.',
      { count },
    ),
    confirmLabel: tr('Lire et remplacer'),
  });
/** Reads their site and fills in their record; those without a site are left out */
export async function readSitesOfSelected(): Promise<void> {
  // A client has a type as soon as they have a record
  const filled = selectedLeads.value.filter((lead) => lead.website && lead.activity).length;
  if (filled && !(await confirmRewrite(filled))) return;
  await forEachSelected(
    async (lead) => {
      if (lead.website)
        upsertLead(await api.post<LeadDetail>(`/leads/${lead.id}/collect`, { mode: 'collect' }));
    },
    () => tr('C’est parti : leurs sites se lisent un par un'),
  );
  void refreshSummary();
}

/** The first e-mails awaiting a yes go out, then the follow-ups run on their own */
export async function approveEmails(leads: readonly LeadSummary[]): Promise<void> {
  await attempt(async () => {
    const { pending, settings } = await api.get<OutboxResponse>('/outbox');
    const wanted = new Set(leads.map((lead) => lead.id));
    const ids = pending.filter((email) => wanted.has(email.leadId)).map((email) => email.id);
    if (!ids.length) {
      toast(tr('Plus rien à valider'), 'info');
      await loadLeads();
      return;
    }
    const ok = await confirmAction({
      title: tr('Envoyer {count} {count:premier e-mail|premiers e-mails} ?', { count: ids.length }),
      message: settings.dryRun
        ? tr('Le mode essai est allumé : tout se passe comme pour de vrai, mais rien ne part.')
        : tr('Ils partent aux heures de bureau, puis les relances suivent jusqu’à une réponse.'),
      confirmLabel: tr('Envoyer'),
    });
    if (!ok) return;
    const report = await api.post<OutboxReport>('/outbox/approve', { ids });
    if (report.done.length)
      toast(tr('{count} {count:e-mail part|e-mails partent}', { count: report.done.length }));
    if (report.skipped.length) toast(trServer(report.skipped[0]!.reason), 'danger');
    clearSelection();
    await loadLeads();
    // The open conversation shows right away that sending has started
    for (const id of [...details.keys()].filter((id) => wanted.has(id)))
      upsertLead(await api.get<LeadDetail>(`/leads/${id}`), { read: true });
    void refreshSummary();
  });
}

/** CSV file, in displayed order (administrators) */
export async function exportCsv(ids: number[]): Promise<void> {
  if (!ids.length) return;
  await attempt(async () => {
    const { csv } = await api.post<{ csv: string }>('/leads/export', { ids });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `clients-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(tr('{count} {count:client exporté|clients exportés}', { count: ids.length }));
  });
}
