/** Un geste pour plusieurs clients : la sélection, ou toute la liste affichée */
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

/** Suivi par quelqu'un, ou par personne (administrateurs) */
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
  /** Qui les suivait avant : « Annuler » rend chacun au sien */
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

/** Un statut de plus pour tous ; une seule date de rappel, une seule raison */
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
/** Le lien est parti autrement que par l'application */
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
/** `status` : statut de l'admin qui imite « Ne plus contacter » */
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
/** Ce qu'on compte leur vendre. En retirer un se fait client par client : ce qu'on avait rempli part avec lui. */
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
/** Une fiche déjà remplie est refaite avec ce que je lis : ce qu'on y a corrigé à la main ne se retrouve pas */
export const confirmRewrite = (count: number): Promise<boolean> =>
  confirmAction({
    title: count > 1 ? tr('Refaire {count} fiches ?', { count }) : tr('Refaire sa fiche ?'),
    message: tr(
      '{count:Elle est refaite|Elles sont refaites} avec ce que je lis sur {count:son site|leurs sites}. Ce que tu y as corrigé à la main est remplacé.',
      { count },
    ),
    confirmLabel: tr('Lire et remplacer'),
  });
/** Lit leur site et remplit leur fiche ; ceux qui n'ont pas de site sont laissés de côté */
export async function readSitesOfSelected(): Promise<void> {
  // Un client a un type dès qu'il a une fiche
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

/** Les premiers e-mails qui attendent un oui partent, puis les relances suivent toutes seules */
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
    // La conversation ouverte montre aussitôt que les envois ont commencé
    for (const id of [...details.keys()].filter((id) => wanted.has(id)))
      upsertLead(await api.get<LeadDetail>(`/leads/${id}`), { read: true });
    void refreshSummary();
  });
}

/** Fichier CSV, dans l'ordre affiché (administrateurs) */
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
