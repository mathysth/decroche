/** Supprimer un client, récupérable 30 jours : dans « Clients supprimés », ou tout de suite avec « Annuler » */
import { tr } from '../../../shared/i18n';
import { api, errorMessage } from '../../api';
import { TRASH_DAYS } from '../../../shared/audit';
import { confirmAction, toast } from '../../feedback';
import { leadName, loadLeads, removeLeadLocally } from '../../leads';
import { deleteWarnings } from '../../modules/registry';
import type { LeadContext } from './context';

export async function removeLead(ctx: LeadContext): Promise<void> {
  const ok = await confirmAction({
    title: tr('Supprimer {name} ?', { name: ctx.lead.value ? leadName(ctx.lead.value) : '' }),
    message: [
      tr('Ses e-mails prévus s’arrêtent. Tu as {days} jours pour le récupérer dans Réglages.', {
        days: TRASH_DAYS,
      }),
      ...(ctx.lead.value ? deleteWarnings(ctx.lead.value) : []),
    ].join(' '),
    confirmLabel: tr('Supprimer'),
    danger: true,
  });
  if (!ok) return;
  const id = ctx.id.value;
  const done = await ctx.act('remove', async () => {
    await api.delete(`/leads/${id}`);
  });
  if (!done) return;
  removeLeadLocally(id);
  ctx.close();
  toast(tr('Supprimé'), 'ok', undefined, {
    label: tr('Annuler'),
    run: () => void undo(id),
  });
}

async function undo(id: number): Promise<void> {
  try {
    await api.post(`/trash/${id}/restore`);
    await loadLeads();
    toast(tr('Récupéré'), 'ok', undefined, { label: tr('Ouvrir'), to: `/clients/${id}` });
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
