import { desc, eq } from 'drizzle-orm';

import type { SaleQuote } from '../../shared/sales.js';
import { coalesce, excluded, jsonValue } from './functions.js';
import { db, nowIso } from './index.js';
import { NotFoundError } from './leads.js';
import { liveLeads, saleQuotes, sales, signedSaleDocuments } from './schema/index.js';

export function storeSignedQuote(id: number, pdf: Buffer): { signedAt: string } {
  const signedAt = nowIso();
  db()
    .insert(signedSaleDocuments)
    .values({ quote_id: id, pdf, uploaded_at: signedAt })
    .onConflictDoUpdate({
      target: signedSaleDocuments.quote_id,
      set: {
        pdf: excluded(signedSaleDocuments.pdf),
        uploaded_at: excluded(signedSaleDocuments.uploaded_at),
      },
    })
    .run();
  return { signedAt };
}

export function readSignedQuote(id: number): Buffer {
  const row = db()
    .select({ pdf: signedSaleDocuments.pdf })
    .from(signedSaleDocuments)
    .where(eq(signedSaleDocuments.quote_id, id))
    .get();
  if (!row) throw new NotFoundError('Signed PDF not found');
  return row.pdf;
}

export function listSignedQuotes(): (SaleQuote & {
  clientName: string;
  saleId: number | null;
  leadId: number | null;
})[] {
  return db()
    .select({
      id: saleQuotes.id,
      number: saleQuotes.number,
      issuedOn: saleQuotes.issued_on,
      validUntil: saleQuotes.valid_until,
      signedAt: signedSaleDocuments.uploaded_at,
      saleId: saleQuotes.sale_id,
      leadId: liveLeads.id,
      clientName: coalesce<string>(
        sales.client_name,
        jsonValue(saleQuotes.content, '$.client.name'),
      ),
    })
    .from(saleQuotes)
    .innerJoin(signedSaleDocuments, eq(signedSaleDocuments.quote_id, saleQuotes.id))
    .leftJoin(sales, eq(sales.id, saleQuotes.sale_id))
    .leftJoin(liveLeads, eq(liveLeads.id, sales.lead_id))
    .orderBy(desc(signedSaleDocuments.uploaded_at), desc(saleQuotes.id))
    .all();
}
