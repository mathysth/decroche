/** Un geste sur une vente et sa ligne au journal, ensemble ou pas du tout */
import { changesBetween, type AuditAction } from '../../../shared/audit.js';
import { audit } from '../../db/audit.js';
import { db, transaction } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
import { getSale, plansOf } from '../../db/sales.js';
import { emitModuleEvent } from '../../modules/queue.js';
import { auditedByModules } from '../../modules/registry.js';

/** Ce qu'on compare : tout ce qui se change, sans les numéros internes */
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

/** `run` renvoie le numéro de la vente quand il la crée. Rien n'est noté si rien n'a changé. */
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
  const row = db().prepare('SELECT sale_id FROM sale_quotes WHERE id = ?').get(quoteId) as
    { sale_id: number | null } | undefined;
  if (!row) throw new NotFoundError('Devis introuvable');
  return row.sale_id;
}
