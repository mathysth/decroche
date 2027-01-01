import type { QuoteClient } from './sales.js';
import type { LeadDetail } from './types.js';

/**
 * What gets printed about the client on a quote or contract: their official name and address first, to be fixed before
 * creating
 */
export function quoteClientOf(lead: LeadDetail): QuoteClient {
  const { record, siretCheck, company } = lead;
  return {
    name:
      record?.legalName ||
      company?.name ||
      siretCheck?.officialName ||
      record?.name ||
      lead.name ||
      '',
    address:
      company?.address ||
      siretCheck?.address ||
      [record?.address, record?.city].filter(Boolean).join(', '),
    email: lead.emailToWrite ?? lead.email,
    siret: record?.siret ?? company?.siret ?? siretCheck?.siret ?? null,
  };
}
