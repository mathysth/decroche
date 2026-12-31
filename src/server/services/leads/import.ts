import { type Journey } from '../../../shared/outbox.js';
import type { ImportReport, ImportRow } from '../../../shared/types.js';
import {
  normalizeEmail,
  normalizePhone,
  normalizeUrl,
  siteKey,
} from '../../../shared/normalize.js';
import { dncRules } from '../../db/dnc.js';
import { transaction } from '../../db/index.js';
import { getLeadRow, insertLead, knownLeads } from '../../db/leads.js';
import {
  describeRule,
  findDuplicate,
  identifiersOf,
  matchDoNotContact,
  type KnownLead,
} from '../../lib/matching.js';
import { salesScope } from '../accounts/context.js';
import { enqueueJob } from '../jobs/index.js';

/** Importe des lignes : dédoublonnage (base et lot), liste « ne plus contacter », collecte lancée si demandé */
export function importRows(
  rows: ImportRow[],
  source: string,
  autoCollect: boolean,
  journey: Journey = 'call_first',
): ImportReport {
  const report: ImportReport = { created: [], duplicates: [], blocked: [], invalid: [] };
  const rules = dncRules();
  const known: KnownLead[] = knownLeads();
  const toCollect: number[] = [];
  const scope = salesScope();

  transaction(() => {
    for (const [index, row] of rows.entries()) {
      const website = row.website ? normalizeUrl(row.website) : null;
      const email = row.email ? normalizeEmail(row.email) : null;
      const label =
        row.name?.trim() || website || email || row.phone?.trim() || `ligne ${index + 1}`;
      if (row.website && !website) {
        report.invalid.push({ label, reason: `adresse de site illisible : ${row.website}` });
        continue;
      }
      if (!row.name?.trim() && !website && !email && !row.phone?.trim()) {
        report.invalid.push({ label, reason: 'ni nom, ni site, ni e-mail, ni téléphone' });
        continue;
      }
      const ids = identifiersOf({ websites: [website], emails: [email], phones: [row.phone] });
      const blocked = matchDoNotContact(ids, rules);
      if (blocked.length > 0) {
        report.blocked.push({ label, reason: blocked.map(describeRule).join(', ') });
        continue;
      }
      const duplicate = findDuplicate(ids, known);
      if (duplicate) {
        // Un commercial n'apprend pas le numéro d'un prospect suivi par un autre compte
        const mine = scope === null || getLeadRow(duplicate.lead.id).assigned_user_id === scope;
        report.duplicates.push({
          label,
          reason: mine ? `${duplicate.reason}, prospect n° ${duplicate.lead.id}` : duplicate.reason,
          ...(mine && { id: duplicate.lead.id }),
        });
        continue;
      }
      const id = insertLead({
        name: row.name?.trim() || null,
        website,
        email,
        phone: row.phone?.trim() || null,
        city: row.city?.trim() || null,
        notes: row.notes?.trim() || null,
        source,
        journey,
      });
      known.push({ id, siteKey: siteKey(website), email, phoneKey: normalizePhone(row.phone) });
      report.created.push({ id, label });
      if (website) toCollect.push(id);
    }
  });

  if (autoCollect) for (const id of toCollect) enqueueJob(id, 'collect');
  return report;
}
