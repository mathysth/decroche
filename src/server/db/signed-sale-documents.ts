import type { SaleQuote } from '../../shared/sales.js';
import { db, nowIso } from './index.js';
import { NotFoundError } from './leads.js';

export function storeSignedQuote(id: number, pdf: Buffer): { signedAt: string } {
  const signedAt = nowIso();
  db()
    .prepare(
      `INSERT INTO signed_sale_documents (quote_id, pdf, uploaded_at) VALUES (?, ?, ?)
    ON CONFLICT (quote_id) DO UPDATE SET pdf = excluded.pdf, uploaded_at = excluded.uploaded_at`,
    )
    .run(id, pdf, signedAt);
  return { signedAt };
}

export function readSignedQuote(id: number): Buffer {
  const row = db().prepare('SELECT pdf FROM signed_sale_documents WHERE quote_id = ?').get(id) as
    { pdf: Uint8Array } | undefined;
  if (!row) throw new NotFoundError('PDF signé introuvable');
  return Buffer.from(row.pdf);
}

export function listSignedQuotes(): (SaleQuote & {
  clientName: string;
  saleId: number | null;
  leadId: number | null;
})[] {
  return db()
    .prepare(
      `SELECT sale_quotes.id, number, issued_on AS issuedOn, valid_until AS validUntil,
    uploaded_at AS signedAt, sale_quotes.sale_id AS saleId, leads.id AS leadId,
    COALESCE(sales.client_name, json_extract(content, '$.client.name')) AS clientName
    FROM sale_quotes JOIN signed_sale_documents ON quote_id = sale_quotes.id
    LEFT JOIN sales ON sales.id = sale_quotes.sale_id
    LEFT JOIN live_leads AS leads ON leads.id = sales.lead_id
    ORDER BY uploaded_at DESC, sale_quotes.id DESC`,
    )
    .all() as unknown as ReturnType<typeof listSignedQuotes>;
}
