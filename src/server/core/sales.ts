/** Sales, for a module: read them, record them, correct them, say when they are paid */
import { z } from 'zod';

import {
  BILLINGS,
  SALE_STATUS_LABELS,
  SALE_STATUSES,
  saleTotals,
  type Sale,
} from '../../shared/sales.js';
import { listProducts } from '../db/products.js';
import { getQuote, getSale, listSales } from '../db/sales.js';
import { ForbiddenError } from '../routes/http.js';
import { Day } from '../routes/sale-fields.js';
import { addSale, changeSale } from '../routes/sales.js';
import { salesScope } from '../services/accounts/context.js';
import { quoteSeller } from '../services/sales/seller.js';
import { defineMethod, MAX_LIST, type CoreMethod } from './method.js';

const Id = z.number().int().positive();
const Status = z.enum(SALE_STATUSES);
const Notes = z.string().max(5000).nullable();
const Deposit = z
  .number()
  .int()
  .min(0)
  .max(100)
  .describe('acompte, en % de ce qui est payé une fois');
const Lines = z
  .array(
    z.object({
      label: z.string().trim().min(1).max(500),
      amountCents: z.number().int().min(0),
      billing: z.enum(BILLINGS).default('once'),
      productId: Id.nullable().default(null),
      description: z.string().max(2000).nullable().default(null),
      price: z.unknown().optional().describe('ses remises, telles que lues sur une vente'),
    }),
  )
  .min(1)
  .max(20);
const Plan = z.object({
  startsOn: Day.nullable().default(null).describe('début de l’abonnement'),
  endsOn: Day.nullable().default(null).describe('fin de l’abonnement, ce jour exclu'),
  payments: z
    .array(
      z.object({
        dueOn: Day,
        amountCents: z.number().int().min(1),
        recurring: z.boolean().default(false).describe('échéance d’un abonnement'),
        label: z.string().trim().max(80).nullable().default(null).describe('« Acompte »'),
      }),
    )
    .max(500),
});

const LINES =
  '{ label: string; description: string | null; amountCents: number; billing: "once" | "monthly" | "yearly"; productId: number | null; price?: object }[]';
const QUOTE = 'id: number; number: string; issuedOn: string; validUntil: string';
const SALE = `{ id: number; clientId: number | null; clientName: string; status: string; statusLabel: string; soldOn: string | null; lines: ${LINES}; depositPercent: number; notes: string | null; onceCents: number; monthlyCents: number; yearlyCents: number; paidCents: number; dueCents: number; payments: { amountCents: number; paidOn: string; recurring: boolean; note: string | null }[]; plan: { dueOn: string; amountCents: number; recurring: boolean; label: string | null; paidCents: number }[] | null /* échéances convenues */; quotes: { ${QUOTE}; signedAt: string | null }[]; by: string | null }`;

function saleOf(sale: Sale) {
  const { paidOnceCents, paidRecurringCents, ...totals } = saleTotals(sale);
  return {
    id: sale.id,
    clientId: sale.leadId,
    clientName: sale.clientName,
    status: sale.status,
    statusLabel: SALE_STATUS_LABELS[sale.status],
    soldOn: sale.soldOn,
    lines: sale.lines,
    depositPercent: sale.depositPercent,
    notes: sale.notes,
    ...totals,
    paidCents: paidOnceCents + paidRecurringCents,
    payments: sale.payments.map(({ id: _id, ...payment }) => payment),
    plan: sale.schedule?.payments ?? null,
    quotes: sale.quotes,
    by: sale.userName,
  };
}

/**
 * Like their screens: quotes and payment schedules belong to the administrator. A job with nobody signed in gets
 * through.
 */
function assertAdmin(): void {
  if (salesScope() !== null) throw new ForbiddenError();
}

export const sales: CoreMethod[] = [
  defineMethod({
    name: 'sales.list',
    about: 'Les ventes, la plus récente d’abord. Tous les montants sont en centimes.',
    permission: 'sales:read',
    input: z.object({
      clientId: Id.optional(),
      status: Status.optional(),
      from: z.string().max(10).optional().describe('vendu depuis ce jour, AAAA-MM-JJ'),
      to: z.string().max(10).optional().describe('vendu jusqu’à ce jour, AAAA-MM-JJ'),
      limit: z.number().int().min(1).max(MAX_LIST).default(1000),
      offset: z.number().int().min(0).default(0),
    }),
    returns: `(${SALE})[]`,
    run: ({ clientId, status, from, to, limit, offset }) =>
      listSales({ scope: salesScope(), leadId: clientId })
        .filter(
          (sale) =>
            (!status || sale.status === status) &&
            (!from || (sale.soldOn ?? '') >= from) &&
            (!to || (!!sale.soldOn && sale.soldOn <= to)),
        )
        .slice(offset, offset + limit)
        .map(saleOf),
  }),
  defineMethod({
    name: 'sales.get',
    about: 'Une vente.',
    permission: 'sales:read',
    input: z.object({ id: Id }),
    returns: SALE,
    run: ({ id }) => saleOf(getSale(id, salesScope())),
  }),
  defineMethod({
    name: 'sales.products',
    about: 'Ce que l’équipe vend, avec ses prix.',
    permission: 'sales:read',
    input: z.object({}),
    returns:
      '{ id: number; name: string; description: string | null; priceMinCents: number | null; priceMaxCents: number | null; billing: "once" | "monthly" | "yearly" }[]',
    run: () =>
      listProducts()
        .filter(({ archived }) => !archived)
        .map(({ id, name, description, priceMinCents, priceMaxCents, billing }) => ({
          id,
          name,
          description,
          priceMinCents,
          priceMaxCents,
          billing,
        })),
  }),
  defineMethod({
    name: 'sales.quote',
    about:
      'Un devis d’une vente, tel qu’il a été créé : à qui, quoi, combien. Pour un administrateur.',
    permission: 'sales:read',
    input: z.object({ id: Id.describe('pris dans quotes d’une vente') }),
    returns: `{ ${QUOTE}; client: { name: string; address: string | null; email: string | null; siret: string | null }; lines: ${LINES}; depositPercent: number; details: string | null }`,
    run: ({ id }) => {
      assertAdmin();
      const { content, ...quote } = getQuote(id);
      const { client, lines, depositPercent, details } = content;
      return { ...quote, client, lines, depositPercent, details };
    },
  }),
  defineMethod({
    name: 'sales.seller',
    about:
      'Les coordonnées de l’équipe, à imprimer sur un document pour un client. Vides tant qu’elles ne sont pas remplies : ui.editSeller les demande. Pour un administrateur.',
    permission: 'sales:read',
    input: z.object({}),
    returns:
      '{ name: string; legalForm: string; address: string; siret: string; email: string; phone: string; vatNote: string }',
    run: () => {
      assertAdmin();
      return quoteSeller();
    },
  }),
  defineMethod({
    name: 'sales.create',
    about: 'Note une vente à un client.',
    permission: 'sales:write',
    input: z.object({
      clientId: Id,
      status: Status,
      soldOn: Day.nullable().default(null),
      lines: Lines,
      depositPercent: Deposit.default(0),
      notes: Notes.default(null),
    }),
    returns: SALE,
    run: ({ clientId, ...sale }) => saleOf(addSale({ ...sale, leadId: clientId })),
  }),
  defineMethod({
    name: 'sales.update',
    about:
      'Corrige une vente. Ce qui n’est pas donné ne change pas. `plan` : les paiements convenus avec le client, qui disent alors ce qui est dû et quand, tant que ce module est allumé ; null l’enlève. Sans lui, tout est dû dès la vente. Seul un administrateur le change.',
    permission: 'sales:write',
    input: z.object({
      id: Id,
      status: Status.optional(),
      soldOn: Day.nullable().optional(),
      lines: Lines.optional(),
      depositPercent: Deposit.optional(),
      notes: Notes.optional(),
      plan: Plan.nullable().optional(),
    }),
    returns: SALE,
    run: ({ id, plan, ...changes }, { moduleId }) => {
      if (plan !== undefined) assertAdmin();
      const { status, soldOn, lines, depositPercent, notes } = getSale(id, salesScope());
      const next = { status, soldOn, lines, depositPercent, notes, ...changes };
      return saleOf(changeSale(id, next, { moduleId, plan }));
    },
  }),
];
