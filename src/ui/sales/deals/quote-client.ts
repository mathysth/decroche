import type { QuoteClient } from '../../../shared/sales';
import type { LeadDetail } from '../../../shared/types';

/** Ce qu'on imprime du client sur un devis : son nom et son adresse officiels d'abord, à corriger avant de créer */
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
