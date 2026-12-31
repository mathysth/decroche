import type { QuoteClient } from '../../../shared/sales';

export function quoteDraft(client: QuoteClient) {
  return {
    name: client.name,
    address: client.address ?? '',
    email: client.email ?? '',
    siret: client.siret ?? '',
    validDays: '30',
    details: '',
  };
}

export type QuoteDraft = ReturnType<typeof quoteDraft>;

export const quoteDays = (value: string): number | null =>
  /^[1-9]\d{0,2}$/.test(value.trim()) && Number(value) <= 365 ? Number(value) : null;

export const quoteBody = ({ name, address, email, siret, validDays, details }: QuoteDraft) => ({
  client: { name, address, email, siret },
  validDays: quoteDays(validDays),
  details,
});
