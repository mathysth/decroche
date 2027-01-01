/** Sales, payments received and quotes, tracked by hand */
import { and, desc, eq, getColumns } from 'drizzle-orm';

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
import { coalesce, excluded } from './functions.js';
import { db, nowIso, transaction } from './index.js';
import { NotFoundError } from './leads.js';
import {
  liveLeads,
  salePayments,
  salePlans,
  saleQuotes,
  sales,
  signedSaleDocuments,
  users,
} from './schema/index.js';
import { isModuleActive, saleModules } from '../modules/registry.js';

type SaleRow = typeof sales.$inferSelect & {
  /** Null: client deleted, their record no longer opens */
  live_lead_id: number | null;
  user_name: string | null;
};

export interface SaleInput {
  status: SaleStatus;
  soldOn: string | null;
  depositPercent: number;
  lines: SaleLine[];
  notes: string | null;
}

/** An old line has neither product nor description */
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

/** The payment schedules noted for this sale, including those of turned-off modules */
export function plansOf(saleId: number): { moduleId: string; plan: PaymentPlan }[] {
  return db()
    .select({ moduleId: salePlans.module_id, plan: salePlans.plan })
    .from(salePlans)
    .where(eq(salePlans.sale_id, saleId))
    .all()
    .map(({ moduleId, plan }) => ({ moduleId, plan: JSON.parse(plan) as PaymentPlan }));
}
/** Null: the sale is due in full again as soon as it is closed */
export function savePlan(saleId: number, moduleId: string, plan: PaymentPlan | null): void {
  if (plan)
    db()
      .insert(salePlans)
      .values({ sale_id: saleId, module_id: moduleId, plan: JSON.stringify(plan) })
      .onConflictDoUpdate({
        target: [salePlans.sale_id, salePlans.module_id],
        set: { plan: excluded(salePlans.plan) },
      })
      .run();
  else
    db()
      .delete(salePlans)
      .where(and(eq(salePlans.sale_id, saleId), eq(salePlans.module_id, moduleId)))
      .run();
}

function paymentsOf(saleId: number): SalePayment[] {
  const rows = db()
    .select({
      id: salePayments.id,
      amountCents: salePayments.amount_cents,
      recurring: salePayments.recurring,
      paidOn: salePayments.paid_on,
      note: salePayments.note,
    })
    .from(salePayments)
    .where(eq(salePayments.sale_id, saleId))
    .orderBy(desc(salePayments.paid_on), desc(salePayments.id))
    .all();
  return rows.map((row) => ({ ...row, recurring: row.recurring === 1 }));
}

function quotesOf(saleId: number): SaleQuote[] {
  return db()
    .select({
      id: saleQuotes.id,
      number: saleQuotes.number,
      issuedOn: saleQuotes.issued_on,
      validUntil: saleQuotes.valid_until,
      signedAt: signedSaleDocuments.uploaded_at,
    })
    .from(saleQuotes)
    .leftJoin(signedSaleDocuments, eq(signedSaleDocuments.quote_id, saleQuotes.id))
    .where(eq(saleQuotes.sale_id, saleId))
    .orderBy(desc(saleQuotes.id))
    .all();
}

/** `scope`: a salesperson only sees the sales of their leads */
export function listSales(filter: {
  scope: number | null;
  leadId?: number;
  saleId?: number;
}): Sale[] {
  const { scope, leadId, saleId } = filter;
  const rows = db()
    .select({ ...getColumns(sales), live_lead_id: liveLeads.id, user_name: users.name })
    .from(sales)
    .leftJoin(liveLeads, eq(liveLeads.id, sales.lead_id))
    .leftJoin(users, eq(users.id, sales.user_id))
    .where(
      and(
        scope === null ? undefined : eq(liveLeads.assigned_user_id, scope),
        leadId === undefined ? undefined : eq(sales.lead_id, leadId),
        saleId === undefined ? undefined : eq(sales.id, saleId),
      ),
    )
    .orderBy(desc(coalesce(sales.sold_on, sales.created_at)), desc(sales.id))
    .all();
  const asOf = dayKey(new Date(), STATS_TIME_ZONE);
  return rows.map((row) => toSale(row, paymentsOf(row.id), quotesOf(row.id), asOf));
}

export function getSale(id: number, scope: number | null): Sale {
  const sale = listSales({ scope, saleId: id })[0];
  if (!sale) throw new NotFoundError('Sale not found');
  return sale;
}

export function createSale(leadId: number, clientName: string, input: SaleInput): number {
  const now = nowIso();
  return db()
    .insert(sales)
    .values({
      lead_id: leadId,
      client_name: clientName,
      status: input.status,
      sold_on: input.soldOn,
      deposit_percent: input.depositPercent,
      lines: JSON.stringify(input.lines),
      notes: input.notes,
      user_id: currentUserId(),
      created_at: now,
      updated_at: now,
    })
    .returning({ id: sales.id })
    .get().id;
}

export function updateSale(id: number, input: SaleInput): void {
  db()
    .update(sales)
    .set({
      status: input.status,
      sold_on: input.soldOn,
      deposit_percent: input.depositPercent,
      lines: JSON.stringify(input.lines),
      notes: input.notes,
      updated_at: nowIso(),
    })
    .where(eq(sales.id, id))
    .run();
}

export function deleteSale(id: number): void {
  db().delete(sales).where(eq(sales.id, id)).run();
}

export function addPayment(saleId: number, payment: Omit<SalePayment, 'id'>): void {
  db()
    .insert(salePayments)
    .values({
      sale_id: saleId,
      amount_cents: payment.amountCents,
      recurring: Number(payment.recurring),
      paid_on: payment.paidOn,
      note: payment.note,
      created_at: nowIso(),
    })
    .run();
}

/** A payment on one of their sales */
export const hasPaid = (leadId: number): boolean =>
  !!db()
    .select({ id: salePayments.id })
    .from(salePayments)
    .innerJoin(sales, eq(sales.id, salePayments.sale_id))
    .where(eq(sales.lead_id, leadId))
    .limit(1)
    .get();

export function deletePayment(saleId: number, paymentId: number): void {
  const result = db()
    .delete(salePayments)
    .where(and(eq(salePayments.id, paymentId), eq(salePayments.sale_id, saleId)))
    .run();
  if (!result.changes) throw new NotFoundError('Payment not found');
}

/** Next number of the year: “D-2026-001” */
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
    const numbers = db().select({ number: saleQuotes.number }).from(saleQuotes).all();
    db()
      .insert(saleQuotes)
      .values({
        sale_id: saleId,
        number: nextQuoteNumber(
          numbers.map((row) => row.number),
          dates.issuedOn.slice(0, 4),
        ),
        issued_on: dates.issuedOn,
        valid_until: dates.validUntil,
        content: JSON.stringify(content),
        created_at: nowIso(),
      })
      .run();
  });
}

export function getQuote(id: number): SaleQuote & { content: QuoteContent } {
  const row = db()
    .select({
      id: saleQuotes.id,
      number: saleQuotes.number,
      issuedOn: saleQuotes.issued_on,
      validUntil: saleQuotes.valid_until,
      content: saleQuotes.content,
    })
    .from(saleQuotes)
    .where(eq(saleQuotes.id, id))
    .get();
  if (!row) throw new NotFoundError('Quote not found');
  const content = JSON.parse(row.content) as QuoteContent;
  return { ...row, content: { ...content, lines: content.lines.map(toLine) } };
}
