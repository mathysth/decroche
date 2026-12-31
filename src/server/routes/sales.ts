/**
 * Ventes : carnet tenu à la main. Un commercial voit et note les ventes de ses prospects ; les paiements, les
 * devis (émis au nom de l'admin) et les suppressions sont réservés à l'admin.
 */
import { Router } from 'express';
import { z } from 'zod';

import {
  BILLINGS,
  BILLING_LABELS,
  isConcluded,
  QUOTE_TEXT_LIMITS,
  SALE_STATUS_LABELS,
  SALE_STATUSES,
  saleTotals,
  type QuoteContent,
  type QuoteSeller,
  type PaymentPlan,
  type QuoteTextField,
  type Sale,
  type SalesPlan,
} from '../../shared/sales.js';
import { priceSaleLines } from '../../shared/sale-pricing.js';
import {
  listSignedQuotes,
  readSignedQuote,
  storeSignedQuote,
} from '../db/signed-sale-documents.js';
import { audit } from '../db/audit.js';
import { getLeadRow, leadRecord } from '../db/leads.js';
import { listProducts } from '../db/products.js';
import {
  addPayment,
  createQuote,
  createSale,
  deletePayment,
  deleteSale,
  getQuote,
  getSale,
  listSales,
  savePlan,
  updateSale,
} from '../db/sales.js';
import { toCsv } from '../../shared/csv.js';
import { normalizeUrl } from '../../shared/normalize.js';
import { assertLeadAccess, requireAdmin } from '../services/accounts/access.js';
import { salesScope } from '../services/accounts/context.js';
import { brandFontCss } from '../services/browser/index.js';
import { addDays } from '../services/outbox/schedule.js';
import { auditedSale, saleOfQuote } from '../services/sales/audited.js';
import { convertPayer, revertUnpaid } from '../services/sales/conversion.js';
import { buildQuoteHtml } from '../services/sales/quote-html.js';
import { draftDocumentText } from '../services/sales/document-writing.js';
import { quotePdf } from '../services/sales/quote-pdf.js';
import { quoteSeller, saveQuoteSeller, sellerForQuote } from '../services/sales/seller.js';
import { BadRequestError, parseBody, parseId } from './http.js';
import { printed, sendPdf, signedPdf, signedPdfBody } from './pdf.js';
import { Day, OptionalText, QuoteClientBody, today } from './sale-fields.js';

export const salesRouter = Router();

/**
 * Corps de « À lui vendre » → JSON à enregistrer, null si rien n'est noté. `values` ne contient que les champs
 * modifiés : les autres sont repris de `current`, tant que leur produit reste choisi.
 */
export function parseSalesPlan(body: unknown, current: SalesPlan | null): string | null {
  const plan = parseBody(
    z.object({
      productIds: z.array(z.number().int().positive()).max(20),
      values: z.record(z.string().max(100), z.string().trim().max(2000)).default({}),
    }),
    body,
  );
  const products = new Map(listProducts().map((product) => [product.id, product]));
  const productIds = [...new Set(plan.productIds)].filter((id) => products.has(id));
  if (!productIds.length) return null;
  const values: Record<string, string> = {};
  for (const field of productIds.flatMap((id) => products.get(id)?.fields ?? [])) {
    const changed = plan.values[field.id];
    let value = changed ?? current?.values?.[field.id];
    if (changed && field.type === 'link') {
      const url = normalizeUrl(changed);
      if (!url) throw new BadRequestError('Lien invalide');
      value = url;
    }
    if (value) values[field.id] = value;
  }
  return JSON.stringify(Object.keys(values).length ? { productIds, values } : { productIds });
}

const Cents = z.number().int().min(0).max(100_000_000);

const DiscountBody = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('percent'),
      value: z.number().int().min(0).max(100),
      label: OptionalText(120),
      description: OptionalText(2000).optional(),
    }),
    z.object({
      type: z.literal('amount'),
      value: Cents,
      label: OptionalText(120),
      description: OptionalText(2000).optional(),
    }),
  ])
  .refine((discount) => discount.value > 0 || discount.label || discount.description, {
    message: 'Indique une remise, un libellé ou une précision.',
  });
const LinePriceBody = z.object({
  grossCents: Cents,
  discount: DiscountBody.nullable(),
  totalDiscount: DiscountBody.nullable(),
  totalShareCents: Cents,
});

const QuoteAmounts = z.object({
  depositPercent: z.number().int().min(0).max(100),
  lines: z
    .array(
      z.object({
        productId: z.number().int().positive().nullable(),
        label: z.string().trim().min(1, 'Décris ce qui est vendu.').max(500),
        description: OptionalText(2000),
        amountCents: Cents,
        billing: z.enum(BILLINGS),
        price: LinePriceBody.optional(),
      }),
    )
    .min(1, 'Ajoute au moins une ligne.')
    .max(20)
    .transform((lines, ctx) => {
      const priced = priceSaleLines(lines);
      if (priced) return priced;
      ctx.addIssue({
        code: 'custom',
        message: 'Une remise dépasse le montant auquel elle s’applique.',
      });
      return z.NEVER;
    }),
});

const SaleBody = QuoteAmounts.extend({
  status: z.enum(SALE_STATUSES),
  soldOn: Day.nullable(),
  notes: OptionalText(5000),
});

const QuoteBody = z.object({
  client: QuoteClientBody,
  validDays: z.number().int().min(1).max(365),
  details: OptionalText(5000),
});

function quoteSnapshot(
  amounts: Pick<QuoteContent, 'lines' | 'depositPercent'>,
  seller: QuoteSeller,
  body: z.infer<typeof QuoteBody>,
) {
  const issuedOn = today();
  return {
    issuedOn,
    validUntil: addDays(issuedOn, body.validDays),
    content: {
      seller,
      client: body.client,
      lines: amounts.lines,
      depositPercent: amounts.depositPercent,
      details: body.details,
    },
  };
}

function issueQuote(
  id: number,
  amounts: Pick<QuoteContent, 'lines' | 'depositPercent'>,
  seller: QuoteSeller,
  body: z.infer<typeof QuoteBody>,
): void {
  const { content, ...dates } = quoteSnapshot(amounts, seller, body);
  createQuote(id, dates, content);
}

function clientName(leadId: number): string {
  const lead = getLeadRow(leadId);
  return leadRecord(lead)?.name || lead.name || lead.website || `Client ${leadId}`;
}

/** Une vente conclue a toujours une date : sans elle, elle manquerait dans le mois */
const saleInput = (body: z.infer<typeof SaleBody>) => ({
  ...body,
  soldOn: isConcluded(body.status) ? (body.soldOn ?? today()) : null,
});

salesRouter.get('/', (req, res) => {
  const leadId = req.query.leadId === undefined ? undefined : parseId(req.query.leadId);
  res.json(listSales({ scope: salesScope(), leadId }));
});

salesRouter.get('/export.csv', (_req, res) => {
  const amount = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
  const rows = listSales({ scope: salesScope() }).map((sale) => {
    const totals = saleTotals(sale);
    return [
      sale.clientName,
      sale.lines.map((line) => `${line.label} (${BILLING_LABELS[line.billing]})`).join(' + '),
      SALE_STATUS_LABELS[sale.status],
      sale.soldOn,
      amount(totals.onceCents),
      amount(totals.monthlyCents),
      amount(totals.yearlyCents),
      amount(totals.paidOnceCents),
      amount(totals.paidRecurringCents),
      amount(totals.dueCents),
      sale.quotes.map((quote) => quote.number).join(', '),
      sale.notes,
    ];
  });
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="ventes-${today()}.csv"`);
  res.send(
    toCsv(
      [
        'client',
        'vendu',
        'avancement',
        'date de vente',
        'montant une fois',
        'par mois',
        'par an',
        'encaissé (une fois)',
        'encaissé (abonnement)',
        'reste à encaisser',
        'devis',
        'notes',
      ],
      rows,
    ),
  );
});

salesRouter.get('/seller', requireAdmin, (_req, res) => {
  res.json(quoteSeller());
});

salesRouter.put('/seller', requireAdmin, (req, res) => {
  const body = parseBody(
    z.object({
      name: z.string().trim().min(1, 'Indique ton nom.').max(200),
      legalForm: z.string().trim().max(200),
      address: z.string().trim().min(1, 'Indique ton adresse.').max(500),
      siret: z.string().trim().min(1, 'Indique ton SIRET.').max(40),
      email: z.string().trim().max(200),
      phone: z.string().trim().max(60),
      vatNote: z.string().trim().max(300),
    }),
    req.body,
  );
  saveQuoteSeller(body);
  res.json(quoteSeller());
});

const QUOTE_SECTIONS: Record<QuoteTextField, string> = {
  quoteDetails: 'Périmètre du devis : prestations, livrables, allers-retours et livraison',
  lineDescription: 'Description d’une seule ligne de prestation du devis',
};
salesRouter.post('/documents/suggest', requireAdmin, async (req, res) => {
  const { field, instructions, current, context } = parseBody(
    z.object({
      field: z.enum(['quoteDetails', 'lineDescription']),
      instructions: z.string().trim().min(1).max(4000),
      current: z.string().max(12000),
      context: z.string().max(2000),
    }),
    req.body,
  );
  res.json(
    await draftDocumentText({
      section: QUOTE_SECTIONS[field],
      limit: QUOTE_TEXT_LIMITS[field],
      instructions,
      current,
      context,
    }),
  );
});

salesRouter.post('/quotes/preview', requireAdmin, async (req, res) => {
  const { lines, depositPercent, ...body } = parseBody(
    QuoteBody.extend(QuoteAmounts.shape),
    req.body,
  );
  const draft = quoteSnapshot({ lines, depositPercent }, quoteSeller(), body);
  res.setHeader('cache-control', 'no-store');
  res.json({ html: buildQuoteHtml({ ...draft, number: null }, await brandFontCss()) });
});

salesRouter.get('/signed-quotes', requireAdmin, (_req, res) => {
  res.json(listSignedQuotes());
});

salesRouter.post('/quotes/:quoteId/signed', requireAdmin, signedPdfBody, (req, res) => {
  const quote = getQuote(parseId(req.params.quoteId));
  const pdf = signedPdf(req.body);
  const store = () => storeSignedQuote(quote.id, pdf);
  const saleId = saleOfQuote(quote.id);
  // Un devis survit à sa vente
  if (saleId === null) audit('quote.signed', { leadId: null, subject: quote.content.client.name });
  res.json(saleId === null ? store() : auditedSale('quote.signed', saleId, store));
});

salesRouter.get('/quotes/:quoteId/signed', requireAdmin, (req, res) => {
  const quote = getQuote(parseId(req.params.quoteId));
  sendPdf(res, readSignedQuote(quote.id), `devis-${quote.number}-signe`, true);
});

salesRouter.get('/quotes/:quoteId', requireAdmin, (req, res) => {
  res.setHeader('cache-control', 'no-store');
  res.json(getQuote(parseId(req.params.quoteId)));
});

salesRouter.get('/quotes/:quoteId/pdf', requireAdmin, async (req, res) => {
  const quote = getQuote(parseId(req.params.quoteId));
  const pdf = await printed(() => quotePdf(quote));
  sendPdf(res, pdf, `devis-${quote.number}`, req.query.download === '1');
});

salesRouter.post('/', (req, res) => {
  res.json(addSale(req.body));
});

/** Note une vente à un client que ce compte peut voir */
export function addSale(input: unknown): Sale {
  const { leadId, ...body } = parseBody(
    SaleBody.extend({ leadId: z.number().int().positive() }),
    input,
  );
  assertLeadAccess(leadId);
  const id = auditedSale('sale.created', null, () =>
    createSale(leadId, clientName(leadId), saleInput(body)),
  );
  return getSale(id, salesScope());
}

/** La vente et son premier devis sont enregistrés ensemble. */
salesRouter.post('/with-quote', requireAdmin, (req, res) => {
  const { leadId, quote, ...body } = parseBody(
    SaleBody.extend({ leadId: z.number().int().positive(), quote: QuoteBody }),
    req.body,
  );
  assertLeadAccess(leadId);
  const name = clientName(leadId);
  const seller = sellerForQuote();
  const sale = saleInput(body);
  const id = auditedSale('sale.created', null, () => {
    const id = createSale(leadId, name, sale);
    issueQuote(id, sale, seller, quote);
    return id;
  });
  res.json(getSale(id, null));
});

/** Corrige une vente que ce compte peut voir. `plan` : l'échéancier d'un module, null pour l'enlever. */
export function changeSale(
  id: number,
  input: unknown,
  { moduleId, plan }: { moduleId?: string; plan?: PaymentPlan | null } = {},
): Sale {
  const scope = salesScope();
  getSale(id, scope);
  const next = saleInput(parseBody(SaleBody, input));
  auditedSale('sale.updated', id, () => {
    updateSale(id, next);
    if (moduleId && plan !== undefined) savePlan(id, moduleId, plan);
  });
  return getSale(id, scope);
}
salesRouter.put('/:id', (req, res) => {
  res.json(changeSale(parseId(req.params.id), req.body));
});

salesRouter.post('/:id/accept-quote', (req, res) => {
  const id = parseId(req.params.id);
  const { quoteId } = parseBody(z.object({ quoteId: z.number().int().positive() }), req.body);
  const scope = salesScope();
  const sale = getSale(id, scope);
  if (sale.status !== 'proposed' || !sale.quotes.some((quote) => quote.id === quoteId))
    throw new BadRequestError('Choisis un devis de cette vente encore proposée.');
  const { lines, depositPercent } = getQuote(quoteId).content;
  auditedSale('sale.updated', id, () =>
    updateSale(id, { status: 'sold', soldOn: today(), depositPercent, lines, notes: sale.notes }),
  );
  res.json(getSale(id, scope));
});

salesRouter.delete('/:id', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  const { leadId } = getSale(id, null);
  auditedSale('sale.deleted', id, () => {
    deleteSale(id);
    revertUnpaid(leadId);
  });
  res.json({ ok: true });
});

salesRouter.post('/:id/payments', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  const { leadId } = getSale(id, null);
  const body = parseBody(
    z.object({
      amountCents: Cents.min(1, 'Indique un montant.'),
      recurring: z.boolean(),
      paidOn: Day,
      note: OptionalText(500),
    }),
    req.body,
  );
  auditedSale('payment.added', id, () => {
    addPayment(id, body);
    convertPayer(leadId);
  });
  res.json(getSale(id, null));
});

salesRouter.delete('/:id/payments/:paymentId', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  const paymentId = parseId(req.params.paymentId);
  const { leadId } = getSale(id, null);
  auditedSale('payment.deleted', id, () => {
    deletePayment(id, paymentId);
    revertUnpaid(leadId);
  });
  res.json(getSale(id, null));
});

/** Devis figé : la vente peut changer ensuite, il garde son contenu et son numéro */
salesRouter.post('/:id/quotes', requireAdmin, (req, res) => {
  const id = parseId(req.params.id);
  const sale = getSale(id, null);
  const { lines, depositPercent, ...quote } = parseBody(
    QuoteBody.extend(QuoteAmounts.partial().shape),
    req.body,
  );
  const seller = sellerForQuote();
  auditedSale('quote.created', id, () =>
    issueQuote(
      id,
      { lines: lines ?? sale.lines, depositPercent: depositPercent ?? sale.depositPercent },
      seller,
      quote,
    ),
  );
  res.json(getSale(id, null));
});

salesRouter.get('/:id', requireAdmin, (req, res) => {
  res.json(getSale(parseId(req.params.id), null));
});
