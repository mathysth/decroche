/** Les fenêtres de Décroche qu'un module ouvre : ce qu'il faut lire avant, puis AskedDialog.vue les montre */
import { api, tr, type LeadDetail, type QuoteSeller, type Sale } from '../../../sdk/ui';

export type Asked =
  | { kind: 'client'; title: string }
  | { kind: 'new-client'; start: { name?: string; email?: string } }
  | { kind: 'sale'; lead: LeadDetail; title?: string; yes?: string }
  | { kind: 'payment'; sale: Sale }
  | { kind: 'seller'; seller: QuoteSeller };

const text = (value: unknown, max: number): string | undefined =>
  (typeof value === 'string' && value.slice(0, max)) || undefined;

export async function askedBy(method: string, input: Record<string, unknown>): Promise<Asked> {
  const title = text(input.title, 200);
  switch (method) {
    case 'ui.addClient':
      return {
        kind: 'new-client',
        start: { name: text(input.name, 200) ?? '', email: text(input.email, 254) ?? '' },
      };
    case 'ui.addSale': {
      const lead = await api.get<LeadDetail>(`/leads/${Number(input.clientId)}`);
      return { kind: 'sale', lead, title, yes: text(input.yes, 60) };
    }
    case 'ui.addPayment':
      return { kind: 'payment', sale: await api.get<Sale>(`/sales/${Number(input.saleId)}`) };
    case 'ui.editSeller':
      return { kind: 'seller', seller: await api.get<QuoteSeller>('/sales/seller') };
    default:
      return { kind: 'client', title: title ?? tr('Quel client ?') };
  }
}
