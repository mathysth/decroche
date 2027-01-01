/** Delete a client, recoverable for 30 days: in “Deleted clients”, or right away with “Undo” */
import { tr } from '../../../shared/i18n';
import { api, errorMessage } from '../../api';
import { TRASH_DAYS } from '../../../shared/audit';
import { confirmAction, toast } from '../../feedback';
import { leadName, loadLeads, removeLeadLocally } from '../../leads';
import { deleteWarnings } from '../../modules/registry';
import type { LeadContext } from './context';

export async function removeLead(ctx: LeadContext): Promise<void> {
  const ok = await confirmAction({
    title: tr('Delete {name}?', { name: ctx.lead.value ? leadName(ctx.lead.value) : '' }),
    message: [
      tr('Their planned emails stop. You have {days} days to restore them in Settings.', {
        days: TRASH_DAYS,
      }),
      ...(ctx.lead.value ? deleteWarnings(ctx.lead.value) : []),
    ].join(' '),
    confirmLabel: tr('Delete'),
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
  toast(tr('Deleted'), 'ok', undefined, {
    label: tr('Cancel'),
    run: () => void undo(id),
  });
}

async function undo(id: number): Promise<void> {
  try {
    await api.post(`/trash/${id}/restore`);
    await loadLeads();
    toast(tr('Restored'), 'ok', undefined, { label: tr('Open'), to: `/clients/${id}` });
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}
