import type { DiscountRule } from './base/index.js';
/**
 * Sales tracked by hand: what was sold to a client (catalog products or free lines), what they paid, and the quotes. A
 * simple ledger: nothing is read or written elsewhere, and this is not invoicing.
 */
import { tr, withColon } from './i18n.js';

/** What we plan to sell to a prospect, noted before the call */
export interface SalesPlan {
  productIds: number[];
  /** Fields of these products filled in on the record: field identifier → value */
  values?: Record<string, string>;
}

export const PRODUCT_FIELD_TYPES = ['link', 'text'] as const;
export type ProductFieldType = (typeof PRODUCT_FIELD_TYPES)[number];
export const PRODUCT_FIELD_TYPE_LABELS: Record<ProductFieldType, string> = {
  link: tr('Link'),
  text: tr('Text'),
};

/** Field that a product adds to the record of prospects we plan to sell it to */
export interface ProductField {
  /** Unique across the whole catalog; does not change when the field is renamed */
  id: string;
  label: string;
  type: ProductFieldType;
}

export const BILLINGS = ['once', 'monthly', 'yearly'] as const;
export type Billing = (typeof BILLINGS)[number];
export const BILLING_LABELS: Record<Billing, string> = {
  once: tr('Once'),
  monthly: tr('Per month'),
  yearly: tr('Per year'),
};

/** Catalog product. Fixed price: `priceMinCents` alone; range: both; both null: to be defined with the client. */
export interface Product {
  id: number;
  name: string;
  description: string | null;
  priceMinCents: number | null;
  priceMaxCents: number | null;
  billing: Billing;
  /** No longer offered, but the clients and sales that use it keep it */
  archived: boolean;
  fields: ProductField[];
}

/** “Subscription, Website” */
export function salesPlanText(plan: SalesPlan, products: readonly Product[]): string {
  return plan.productIds
    .flatMap((id) => products.find((product) => product.id === id)?.name ?? [])
    .join(', ');
}

/** “Site link: https://…, Access: …”, empty fields excluded */
export function salesPlanValuesText(plan: SalesPlan, products: readonly Product[]): string {
  return products
    .filter((product) => plan.productIds.includes(product.id))
    .flatMap((product) => product.fields)
    .flatMap(({ id, label }) => (plan.values?.[id] ? `${withColon(label)} ${plan.values[id]}` : []))
    .join(', ');
}

/** New sale line: a fixed price is carried over, a range leaves the amount to be entered (null) */
export function lineFromProduct(
  product: Product,
): Omit<SaleLine, 'amountCents'> & { amountCents: number | null } {
  return {
    productId: product.id,
    label: product.name,
    description: product.description,
    amountCents: product.priceMaxCents === null ? product.priceMinCents : null,
    billing: product.billing,
  };
}

/** `ended`: client gone, the subscription no longer counts; what was sold once still counts */
export const SALE_STATUSES = [
  'proposed',
  'sold',
  'in_progress',
  'delivered',
  'ended',
  'lost',
] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];
export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  proposed: tr('Proposed'),
  sold: tr('Sold'),
  in_progress: tr('In progress'),
  delivered: tr('Delivered'),
  ended: tr('Stopped'),
  lost: tr('Lost'),
};

export type SaleDiscount = DiscountRule & { label: string | null; description?: string | null };
export interface SaleLinePrice {
  grossCents: number;
  discount: SaleDiscount | null;
  /** The global rule is kept on the first one-off payment line. */
  totalDiscount: SaleDiscount | null;
  totalShareCents: number;
}

export interface SaleLine {
  /** Catalog product the line comes from; null: free line */
  productId: number | null;
  label: string;
  /** Printed under the label in the quote */
  description: string | null;
  amountCents: number;
  billing: Billing;
  price?: SaleLinePrice;
}

export interface SalePayment {
  id: number;
  amountCents: number;
  /** Subscription payment: it does not reduce the balance due on the one-off amount */
  recurring: boolean;
  /** Calendar day, YYYY-MM-DD */
  paidOn: string;
  note: string | null;
}

export interface SaleQuote {
  id: number;
  number: string;
  issuedOn: string;
  validUntil: string;
  signedAt?: string | null;
}

export interface SaleSchedule {
  /** Due to date, minus what is paid */
  dueCents: number;
  /** The subscription is currently running */
  active: boolean;
  /** Due date by due date, when they are known */
  payments?: TrackedPayment[];
}

/** An agreed payment */
export interface PlannedPayment {
  /** YYYY-MM-DD */
  dueOn: string;
  amountCents: number;
  /** Subscription due date: only subscription payments settle it */
  recurring: boolean;
  label: string | null;
}
export interface TrackedPayment extends PlannedPayment {
  paidCents: number;
}
/**
 * Payment schedule agreed with the client. `startsOn`, `endsOn` (excluded): when their subscription runs; null: no
 * limit.
 */
export interface PaymentPlan {
  startsOn: string | null;
  endsOn: string | null;
  payments: PlannedPayment[];
}

/** What is due and paid to date: a payment settles the oldest due dates of its kind */
export function trackPlan(
  { startsOn, endsOn, payments }: PaymentPlan,
  received: readonly Pick<SalePayment, 'amountCents' | 'recurring' | 'paidOn'>[],
  asOf: string,
): Required<SaleSchedule> {
  const left = (recurring: boolean) =>
    received
      .filter((payment) => payment.recurring === recurring && payment.paidOn <= asOf)
      .reduce((sum, { amountCents }) => sum + amountCents, 0);
  const pots = { once: left(false), recurring: left(true) };
  const tracked = [...payments]
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
    .map((payment) => {
      const pot = payment.recurring ? 'recurring' : 'once';
      const paidCents = Math.min(payment.amountCents, pots[pot]);
      pots[pot] -= paidCents;
      return { ...payment, paidCents };
    });
  return {
    dueCents: tracked
      .filter(({ dueOn }) => dueOn <= asOf)
      .reduce((sum, { amountCents, paidCents }) => sum + amountCents - paidCents, 0),
    active: (!startsOn || startsOn <= asOf) && (!endsOn || endsOn > asOf),
    payments: tracked,
  };
}

export interface Sale {
  id: number;
  /** Null: prospect deleted since */
  leadId: number | null;
  clientName: string;
  status: SaleStatus;
  soldOn: string | null;
  /** Deposit asked on order, as a % of what is sold once (0: none) */
  depositPercent: number;
  lines: SaleLine[];
  notes: string | null;
  userName: string | null;
  payments: SalePayment[];
  quotes: SaleQuote[];
  /** Agreed payment schedule; without it, everything sold once is due at the sale */
  schedule?: SaleSchedule | null;
  /** What each enabled module knows about this sale */
  modules?: Record<string, unknown>;
}

/** Quote texts the AI can suggest, and their length */
export const QUOTE_TEXT_LIMITS = { quoteDetails: 5000, lineDescription: 2000 } as const;
export type QuoteTextField = keyof typeof QUOTE_TEXT_LIMITS;

/** Quote issuer */
export interface QuoteSeller {
  name: string;
  legalForm: string;
  address: string;
  siret: string;
  email: string;
  phone: string;
  /** VAT notice printed under the total */
  vatNote: string;
}

export interface QuoteClient {
  name: string;
  address: string | null;
  email: string | null;
  siret: string | null;
}

/** Frozen content of a quote: changing the sale afterwards does not change it */
export interface QuoteContent {
  seller: QuoteSeller;
  client: QuoteClient;
  lines: SaleLine[];
  depositPercent: number;
  details: string | null;
}

export interface LineTotals {
  onceCents: number;
  monthlyCents: number;
  yearlyCents: number;
}

export function lineTotals(lines: readonly SaleLine[]): LineTotals {
  const sum = (billing: Billing) =>
    lines
      .filter((line) => line.billing === billing)
      .reduce((total, line) => total + line.amountCents, 0);
  return { onceCents: sum('once'), monthlyCents: sum('monthly'), yearlyCents: sum('yearly') };
}

export function depositCents(onceCents: number, percent: number): number {
  return Math.round((onceCents * percent) / 100);
}

const CONCLUDED: readonly SaleStatus[] = ['sold', 'in_progress', 'delivered', 'ended'];
/** Closed sale: it counts in the amounts */
export function isConcluded(status: SaleStatus): boolean {
  return CONCLUDED.includes(status);
}

const paid = (sale: Sale, recurring: boolean) =>
  sale.payments
    .filter((payment) => payment.recurring === recurring)
    .reduce((total, payment) => total + payment.amountCents, 0);

export interface SaleTotals extends LineTotals {
  paidOnceCents: number;
  paidRecurringCents: number;
  /** Left to collect, per the payment schedule if there is one */
  dueCents: number;
}

export function saleTotals(sale: Sale): SaleTotals {
  const totals = lineTotals(sale.lines);
  const paidOnceCents = paid(sale, false);
  const due = sale.status !== 'ended' ? sale.schedule?.dueCents : undefined;
  return {
    ...totals,
    paidOnceCents,
    paidRecurringCents: paid(sale, true),
    dueCents: isConcluded(sale.status) ? (due ?? Math.max(0, totals.onceCents - paidOnceCents)) : 0,
  };
}

export interface SalesSummary {
  /** Sold once this month, excluding subscriptions */
  soldMonthCents: number;
  soldCents: number;
  collectedMonthCents: number;
  collectedCents: number;
  dueCents: number;
  /** Running subscriptions, brought back to a monthly amount */
  recurringMonthlyCents: number;
  /** Clients who have at least one */
  subscribers: number;
}

/** `month`: YYYY-MM */
export function salesSummary(sales: readonly Sale[], month: string): SalesSummary {
  const summary: SalesSummary = {
    soldMonthCents: 0,
    soldCents: 0,
    collectedMonthCents: 0,
    collectedCents: 0,
    dueCents: 0,
    recurringMonthlyCents: 0,
    subscribers: 0,
  };
  const subscribers = new Set<number | string>();
  for (const sale of sales) {
    for (const payment of sale.payments) {
      summary.collectedCents += payment.amountCents;
      if (payment.paidOn.startsWith(month)) summary.collectedMonthCents += payment.amountCents;
    }
    if (!isConcluded(sale.status)) continue;
    const totals = saleTotals(sale);
    summary.soldCents += totals.onceCents;
    if (sale.soldOn?.startsWith(month)) summary.soldMonthCents += totals.onceCents;
    summary.dueCents += totals.dueCents;
    const recurring = totals.monthlyCents + Math.round(totals.yearlyCents / 12);
    if (sale.status !== 'ended' && sale.schedule?.active !== false && recurring > 0) {
      summary.recurringMonthlyCents += recurring;
      // A client deleted since only has their name left
      subscribers.add(sale.leadId ?? sale.clientName);
    }
  }
  return { ...summary, subscribers: subscribers.size };
}

/** “1 490,50 €” → 149050; null if it is not a positive or zero amount */
export function parseEuros(value: string): number | null {
  const text = value.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}
