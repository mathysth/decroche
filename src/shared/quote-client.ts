import type { QuoteClient } from './sales.js';
import type { LeadDetail } from './types.js';

/** Ce qu'on imprime du client sur un devis ou un contrat : son nom et son adresse officiels d'abord, à corriger avant de créer */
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
