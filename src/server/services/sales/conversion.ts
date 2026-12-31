/**
 * Un client qui paie devient « Client converti ». Le paiement retiré (une erreur, « Annuler »), il retrouve ses statuts
 * d'avant, sauf si on lui en a donné un autre entre-temps.
 */
import { allStatuses, getLeadRow, statusFields, updateLead } from '../../db/leads.js';
import { hasPaid } from '../../db/sales.js';
import { isStatusKey, roleOf, statusFor } from '../../db/statuses.js';
import { stopOpenSequence } from '../outbox/sequences.js';

/** `leadId` null : client supprimé, sa vente reste. À appeler dans la transaction du paiement. */
export function convertPayer(leadId: number | null): void {
  if (leadId === null) return;
  const lead = getLeadRow(leadId);
  const role = roleOf(lead.status);
  if (role === 'converti' || role === 'ne_plus_contacter') return;
  updateLead(leadId, {
    status: statusFor('converti'),
    converted_from: JSON.stringify(allStatuses(lead)),
  });
  stopOpenSequence(leadId, 'lead_closed');
}

export function revertUnpaid(leadId: number | null): void {
  if (leadId === null || hasPaid(leadId)) return;
  const lead = getLeadRow(leadId);
  if (roleOf(lead.status) !== 'converti' || !lead.converted_from) return;
  const before = (JSON.parse(lead.converted_from) as string[]).filter((key) => isStatusKey(key));
  if (before.length) updateLead(leadId, statusFields(before));
}
