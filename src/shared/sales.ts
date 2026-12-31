import type { DiscountRule } from './base/index.js';
/**
 * Ventes suivies à la main : ce qui a été vendu à un client (produits du catalogue ou lignes libres), ce qu'il a
 * payé, et les devis. Un simple carnet : rien n'est lu ni écrit ailleurs, et ce n'est pas une facturation.
 */
import { tr } from './i18n.js';

/** Ce qu'on compte vendre à un prospect, noté avant l'appel */
export interface SalesPlan {
  productIds: number[];
  /** Champs de ces produits remplis sur la fiche : identifiant du champ → valeur */
  values?: Record<string, string>;
}

export const PRODUCT_FIELD_TYPES = ['link', 'text'] as const;
export type ProductFieldType = (typeof PRODUCT_FIELD_TYPES)[number];
export const PRODUCT_FIELD_TYPE_LABELS: Record<ProductFieldType, string> = {
  link: tr('Lien'),
  text: tr('Texte'),
};

/** Champ qu'un produit ajoute à la fiche des prospects à qui on compte le vendre */
export interface ProductField {
  /** Unique dans tout le catalogue ; ne change pas quand le champ est renommé */
  id: string;
  label: string;
  type: ProductFieldType;
}

export const BILLINGS = ['once', 'monthly', 'yearly'] as const;
export type Billing = (typeof BILLINGS)[number];
export const BILLING_LABELS: Record<Billing, string> = {
  once: tr('Une fois'),
  monthly: tr('Par mois'),
  yearly: tr('Par an'),
};

/**
 * Produit du catalogue. Prix fixe : `priceMinCents` seul ; tranche : les deux ; les deux à null : à définir
 * avec le client.
 */
export interface Product {
  id: number;
  name: string;
  description: string | null;
  priceMinCents: number | null;
  priceMaxCents: number | null;
  billing: Billing;
  /** Plus proposé, mais les clients et ventes qui l'utilisent le gardent */
  archived: boolean;
  fields: ProductField[];
}

/** « Abonnement, Site web » */
export function salesPlanText(plan: SalesPlan, products: readonly Product[]): string {
  return plan.productIds
    .flatMap((id) => products.find((product) => product.id === id)?.name ?? [])
    .join(', ');
}

/** « Lien du site : https://…, Accès : … », champs vides exclus */
export function salesPlanValuesText(plan: SalesPlan, products: readonly Product[]): string {
  return products
    .filter((product) => plan.productIds.includes(product.id))
    .flatMap((product) => product.fields)
    .flatMap(({ id, label }) => (plan.values?.[id] ? `${label} : ${plan.values[id]}` : []))
    .join(', ');
}

/** Nouvelle ligne de vente : un prix fixe est repris, une tranche laisse le montant à saisir (null) */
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

/** `ended` : client parti, l'abonnement ne compte plus ; ce qui a été vendu une fois compte toujours */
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
  proposed: tr('Proposé'),
  sold: tr('Vendu'),
  in_progress: tr('En cours'),
  delivered: tr('Livré'),
  ended: tr('Arrêté'),
  lost: tr('Perdu'),
};

export type SaleDiscount = DiscountRule & { label: string | null; description?: string | null };
export interface SaleLinePrice {
  grossCents: number;
  discount: SaleDiscount | null;
  /** La règle globale est conservée sur la première ligne de paiement unique. */
  totalDiscount: SaleDiscount | null;
  totalShareCents: number;
}

export interface SaleLine {
  /** Produit du catalogue dont vient la ligne ; null : ligne libre */
  productId: number | null;
  label: string;
  /** Imprimée sous le libellé dans le devis */
  description: string | null;
  amountCents: number;
  billing: Billing;
  price?: SaleLinePrice;
}

export interface SalePayment {
  id: number;
  amountCents: number;
  /** Paiement d'un abonnement : il ne réduit pas le reste à payer du montant vendu une fois */
  recurring: boolean;
  /** Jour civil, AAAA-MM-JJ */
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
  /** Dû à ce jour, moins ce qui est payé */
  dueCents: number;
  /** L'abonnement court en ce moment */
  active: boolean;
  /** Échéance par échéance, quand elles sont connues */
  payments?: TrackedPayment[];
}

/** Un paiement convenu */
export interface PlannedPayment {
  /** AAAA-MM-JJ */
  dueOn: string;
  amountCents: number;
  /** Échéance d'un abonnement : seuls les paiements d'abonnement la règlent */
  recurring: boolean;
  label: string | null;
}
export interface TrackedPayment extends PlannedPayment {
  paidCents: number;
}
/** Échéancier convenu avec le client. `startsOn`, `endsOn` (exclu) : quand court son abonnement ; null : sans limite. */
export interface PaymentPlan {
  startsOn: string | null;
  endsOn: string | null;
  payments: PlannedPayment[];
}

/** Ce qui est dû et payé à ce jour : un versement règle les échéances les plus anciennes de sa sorte */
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
  /** Null : prospect supprimé depuis */
  leadId: number | null;
  clientName: string;
  status: SaleStatus;
  soldOn: string | null;
  /** Acompte demandé à la commande, en % de ce qui est vendu une fois (0 : aucun) */
  depositPercent: number;
  lines: SaleLine[];
  notes: string | null;
  userName: string | null;
  payments: SalePayment[];
  quotes: SaleQuote[];
  /** Échéancier convenu ; sans lui, tout ce qui est vendu une fois est dû dès la vente */
  schedule?: SaleSchedule | null;
  /** Ce que chaque module allumé sait de cette vente */
  modules?: Record<string, unknown>;
}

/** Textes d'un devis que l'IA peut proposer, et leur longueur */
export const QUOTE_TEXT_LIMITS = { quoteDetails: 5000, lineDescription: 2000 } as const;
export type QuoteTextField = keyof typeof QUOTE_TEXT_LIMITS;

/** Émetteur du devis */
export interface QuoteSeller {
  name: string;
  legalForm: string;
  address: string;
  siret: string;
  email: string;
  phone: string;
  /** Mention de TVA imprimée sous le total */
  vatNote: string;
}

export interface QuoteClient {
  name: string;
  address: string | null;
  email: string | null;
  siret: string | null;
}

/** Contenu figé d'un devis : modifier la vente ensuite ne le change pas */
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
/** Vente conclue : elle compte dans les montants */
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
  /** Reste à encaisser, selon l’échéancier s’il y en a un */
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
  /** Vendu une fois ce mois-ci, hors abonnements */
  soldMonthCents: number;
  soldCents: number;
  collectedMonthCents: number;
  collectedCents: number;
  dueCents: number;
  /** Abonnements en cours, ramenés au mois */
  recurringMonthlyCents: number;
  /** Clients qui en ont au moins un */
  subscribers: number;
}

/** `month` : AAAA-MM */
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
      // Un client supprimé depuis n'a plus que son nom
      subscribers.add(sale.leadId ?? sale.clientName);
    }
  }
  return { ...summary, subscribers: subscribers.size };
}

/** « 1 490,50 € » → 149050 ; null si ce n'est pas un montant positif ou nul */
export function parseEuros(value: string): number | null {
  const text = value.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}
