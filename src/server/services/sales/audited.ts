/** An action on a sale and its audit log line, together or not at all */
import { eq } from 'drizzle-orm';

import { changesBetween, type AuditAction } from '../../../shared/audit.js';
import { audit } from '../../db/audit.js';
import { db, transaction } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
import { getSale, plansOf } from '../../db/sales.js';
import { saleQuotes } from '../../db/schema/index.js';
import { emitModuleEvent } from '../../modules/queue.js';
import { auditedByModules } from '../../modules/registry.js';

/** What we compare: everything that can be changed, without the internal ids */
function facts(id: number) {
  const sale = getSale(id, null);
  const own = auditedByModules(id);
  return {
    sale,
    marks: own.marks,
    values: {
      status: sale.status,
      soldOn: sale.soldOn,
      depositPercent: sale.depositPercent,
      lines: sale.lines,
      notes: sale.notes,
      payments: sale.payments.map(({ id: _id, ...payment }) => payment),
      quotes: sale.quotes.map(({ number, signedAt }) => ({ number, signedAt })),
      plan: plansOf(id).flatMap(({ plan }) => plan.payments),
      ...own.values,
    },
  };
}

/** `run` returns the sale's id when it creates it. Nothing is recorded if nothing changed. */
export function auditedSale(action: AuditAction, saleId: null, run: () => number): number;
export function auditedSale<T>(action: AuditAction, saleId: number, run: () => T): T;
export function auditedSale<T>(action: AuditAction, saleId: number | null, run: () => T): T {
  return transaction(() => {
    const before = saleId === null ? null : facts(saleId);
    const result = run();
    const id = saleId ?? Number(result);
    const after = action === 'sale.deleted' ? null : facts(id);
    const changes = changesBetween(before?.values ?? null, after?.values ?? null);
    if (changes.length) {
      const { leadId, clientName } = (after ?? before)!.sale;
      audit(action, {
        leadId,
        saleId: id,
        subject: clientName,
        changes,
        marks: before?.marks,
      });
      emitModuleEvent('sale.changed', leadId, { saleId: id, action });
    }
    return result;
  });
}

export function saleOfQuote(quoteId: number): number | null {
  const row = db()
    .select({ sale_id: saleQuotes.sale_id })
    .from(saleQuotes)
    .where(eq(saleQuotes.id, quoteId))
    .get();
  if (!row) throw new NotFoundError('Quote not found');
  return row.sale_id;
}
