/** Ventes, paiements reçus et devis, suivis à la main */
import {
  trackPlan,
  type PaymentPlan,
  type QuoteContent,
  type Sale,
  type SaleLine,
  type SalePayment,
  type SaleQuote,
  type SaleStatus,
} from '../../shared/sales.js';
import { STATS_TIME_ZONE } from '../../shared/zoned.js';
import { dayKey } from '../services/outbox/schedule.js';
import { currentUserId } from '../services/accounts/context.js';
import { db, nowIso, transaction } from './index.js';
import { NotFoundError } from './leads.js';
import { isModuleActive, saleModules } from '../modules/registry.js';

interface SaleRow {
  id: number;
  lead_id: number | null;
  /** Null : client supprimé, sa fiche ne s'ouvre plus */
  live_lead_id: number | null;
  client_name: string;
  status: SaleStatus;
  sold_on: string | null;
  deposit_percent: number;
  lines: string;
  notes: string | null;
  user_name: string | null;
}

export interface SaleInput {
  status: SaleStatus;
  soldOn: string | null;
  depositPercent: number;
  lines: SaleLine[];
  notes: string | null;
}

/** Une ancienne ligne n'a ni produit ni description */
const toLine = (line: SaleLine): SaleLine => ({
  productId: line.productId ?? null,
  label: line.label,
  description: line.description ?? null,
  amountCents: line.amountCents,
  billing: line.billing,
  ...(line.price ? { price: line.price } : {}),
});

const toSale = (row: SaleRow, payments: SalePayment[], quotes: SaleQuote[], asOf: string): Sale => {
  const { modules, schedule } = saleModules(row.id, payments, asOf);
  const agreed = plansOf(row.id).find(({ moduleId }) => isModuleActive(moduleId));
  return {
    id: row.id,
    leadId: row.live_lead_id,
    clientName: row.client_name,
    status: row.status,
    soldOn: row.sold_on,
    depositPercent: row.deposit_percent,
    lines: (JSON.parse(row.lines) as SaleLine[]).map(toLine),
    notes: row.notes,
    userName: row.user_name,
    payments,
    quotes,
    modules,
    schedule: agreed ? trackPlan(agreed.plan, payments, asOf) : schedule,
  };
};

/** Les échéanciers notés pour cette vente, ceux des modules éteints compris */
export function plansOf(saleId: number): { moduleId: string; plan: PaymentPlan }[] {
  const rows = db()
    .prepare('SELECT module_id, plan FROM sale_plans WHERE sale_id = ?')
    .all(saleId) as { module_id: string; plan: string }[];
  return rows.map(({ module_id: moduleId, plan }) => ({
    moduleId,
    plan: JSON.parse(plan) as PaymentPlan,
  }));
}
/** Null : la vente redevient due en entier dès qu'elle est conclue */
export function savePlan(saleId: number, moduleId: string, plan: PaymentPlan | null): void {
  if (plan)
    db()
      .prepare('INSERT OR REPLACE INTO sale_plans (sale_id, module_id, plan) VALUES (?, ?, ?)')
      .run(saleId, moduleId, JSON.stringify(plan));
  else
    db()
      .prepare('DELETE FROM sale_plans WHERE sale_id = ? AND module_id = ?')
      .run(saleId, moduleId);
}

function paymentsOf(saleId: number): SalePayment[] {
  const rows = db()
    .prepare(
      `SELECT id, amount_cents AS amountCents, recurring, paid_on AS paidOn, note
       FROM sale_payments WHERE sale_id = ? ORDER BY paid_on DESC, id DESC`,
    )
    .all(saleId) as unknown as (Omit<SalePayment, 'recurring'> & { recurring: number })[];
  return rows.map((row) => ({ ...row, recurring: row.recurring === 1 }));
}

function quotesOf(saleId: number): SaleQuote[] {
  return db()
    .prepare(
      `SELECT sale_quotes.id, number, issued_on AS issuedOn, valid_until AS validUntil, uploaded_at AS signedAt
       FROM sale_quotes LEFT JOIN signed_sale_documents ON quote_id = sale_quotes.id
       WHERE sale_id = ? ORDER BY sale_quotes.id DESC`,
    )
    .all(saleId) as unknown as SaleQuote[];
}

/** `scope` : un commercial ne voit que les ventes de ses prospects */
export function listSales(filter: {
  scope: number | null;
  leadId?: number;
  saleId?: number;
}): Sale[] {
  const where: string[] = [];
  const params: number[] = [];
  if (filter.scope !== null) {
    where.push('leads.assigned_user_id = ?');
    params.push(filter.scope);
  }
  if (filter.leadId !== undefined) {
    where.push('sales.lead_id = ?');
    params.push(filter.leadId);
  }
  if (filter.saleId !== undefined) {
    where.push('sales.id = ?');
    params.push(filter.saleId);
  }
  const rows = db()
    .prepare(
      `SELECT sales.*, leads.id AS live_lead_id, users.name AS user_name FROM sales
       LEFT JOIN live_leads AS leads ON leads.id = sales.lead_id
       LEFT JOIN users ON users.id = sales.user_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY COALESCE(sales.sold_on, sales.created_at) DESC, sales.id DESC`,
    )
    .all(...params) as unknown as SaleRow[];
  const asOf = dayKey(new Date(), STATS_TIME_ZONE);
  return rows.map((row) => toSale(row, paymentsOf(row.id), quotesOf(row.id), asOf));
}

export function getSale(id: number, scope: number | null): Sale {
  const sale = listSales({ scope, saleId: id })[0];
  if (!sale) throw new NotFoundError('Vente introuvable');
  return sale;
}

export function createSale(leadId: number, clientName: string, input: SaleInput): number {
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO sales (lead_id, client_name, status, sold_on, deposit_percent, lines, notes, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      leadId,
      clientName,
      input.status,
      input.soldOn,
      input.depositPercent,
      JSON.stringify(input.lines),
      input.notes,
      currentUserId(),
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function updateSale(id: number, input: SaleInput): void {
  db()
    .prepare(
      `UPDATE sales SET status = ?, sold_on = ?, deposit_percent = ?, lines = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      input.status,
      input.soldOn,
      input.depositPercent,
      JSON.stringify(input.lines),
      input.notes,
      nowIso(),
      id,
    );
}

export function deleteSale(id: number): void {
  db().prepare('DELETE FROM sales WHERE id = ?').run(id);
}

export function addPayment(saleId: number, payment: Omit<SalePayment, 'id'>): void {
  db()
    .prepare(
      `INSERT INTO sale_payments (sale_id, amount_cents, recurring, paid_on, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      saleId,
      payment.amountCents,
      Number(payment.recurring),
      payment.paidOn,
      payment.note,
      nowIso(),
    );
}

/** Un paiement sur une de ses ventes */
export const hasPaid = (leadId: number): boolean =>
  !!db()
    .prepare(
      `SELECT 1 FROM sale_payments JOIN sales ON sales.id = sale_payments.sale_id
       WHERE sales.lead_id = ? LIMIT 1`,
    )
    .get(leadId);

export function deletePayment(saleId: number, paymentId: number): void {
  const result = db()
    .prepare('DELETE FROM sale_payments WHERE id = ? AND sale_id = ?')
    .run(paymentId, saleId);
  if (!result.changes) throw new NotFoundError('Paiement introuvable');
}

/** Numéro suivant de l'année : « D-2026-001 » */
export function nextQuoteNumber(numbers: readonly string[], year: string): string {
  const prefix = `D-${year}-`;
  const last = numbers
    .filter((number) => number.startsWith(prefix))
    .reduce((max, number) => Math.max(max, Number(number.slice(prefix.length))), 0);
  return `${prefix}${String(last + 1).padStart(3, '0')}`;
}

export function createQuote(
  saleId: number,
  dates: { issuedOn: string; validUntil: string },
  content: QuoteContent,
): void {
  transaction(() => {
    const numbers = db().prepare('SELECT number FROM sale_quotes').all() as { number: string }[];
    db()
      .prepare(
        `INSERT INTO sale_quotes (sale_id, number, issued_on, valid_until, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        saleId,
        nextQuoteNumber(
          numbers.map((row) => row.number),
          dates.issuedOn.slice(0, 4),
        ),
        dates.issuedOn,
        dates.validUntil,
        JSON.stringify(content),
        nowIso(),
      );
  });
}

export function getQuote(id: number): SaleQuote & { content: QuoteContent } {
  const row = db()
    .prepare(
      `SELECT id, number, issued_on AS issuedOn, valid_until AS validUntil, content
       FROM sale_quotes WHERE id = ?`,
    )
    .get(id) as unknown as (SaleQuote & { content: string }) | undefined;
  if (!row) throw new NotFoundError('Devis introuvable');
  const content = JSON.parse(row.content) as QuoteContent;
  return { ...row, content: { ...content, lines: content.lines.map(toLine) } };
}
