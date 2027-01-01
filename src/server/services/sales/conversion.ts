/**
 * A client who pays becomes “Converted client”. When the payment is removed (a mistake, “Undo”), they get their
 * previous statuses back, unless they were given another one in the meantime.
 */
import { allStatuses, getLeadRow, statusFields, updateLead } from '../../db/leads.js';
import { hasPaid } from '../../db/sales.js';
import { isStatusKey, roleOf, statusFor } from '../../db/statuses.js';
import { stopOpenSequence } from '../outbox/sequences.js';

/** `leadId` null: client deleted, their sale stays. To be called within the payment's transaction. */
export function convertPayer(leadId: number | null): void {
  if (leadId === null) return;
  const lead = getLeadRow(leadId);
  const role = roleOf(lead.status);
  if (role === 'converted' || role === 'do_not_contact') return;
  updateLead(leadId, {
    status: statusFor('converted'),
    converted_from: JSON.stringify(allStatuses(lead)),
  });
  stopOpenSequence(leadId, 'lead_closed');
}

export function revertUnpaid(leadId: number | null): void {
  if (leadId === null || hasPaid(leadId)) return;
  const lead = getLeadRow(leadId);
  if (roleOf(lead.status) !== 'converted' || !lead.converted_from) return;
  const before = (JSON.parse(lead.converted_from) as string[]).filter((key) => isStatusKey(key));
  if (before.length) updateLead(leadId, statusFields(before));
}
