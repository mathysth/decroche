import { asc } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import type { ProductField, QuoteContent, SaleLine, SalesPlan } from '../../../shared/sales.js';
import { db } from '../../db/index.js';
import { eraseLead, insertLead, restoreLead, trashLead } from '../../db/leads.js';
import { createProduct, listProducts, updateProduct } from '../../db/products.js';
import {
  createQuote,
  createSale,
  deleteSale,
  getSale,
  listSales,
  nextQuoteNumber,
} from '../../db/sales.js';
import { saleQuotes } from '../../db/schema/index.js';
import { parseSalesPlan } from '../../routes/sales.js';
import { buildQuoteHtml } from './quote-html.js';

const site: SaleLine = {
  productId: 2,
  label: 'Site <b>',
  description: 'Three <i>pages',
  amountCents: 49_000,
  billing: 'once',
};
const content: QuoteContent = {
  seller: {
    name: 'Vendeur',
    legalForm: 'EI',
    address: '1 rue Test',
    siret: '',
    email: '',
    phone: '',
    vatNote: 'TVA non applicable',
  },
  client: { name: 'Client', address: null, email: null, siret: null },
  lines: [
    site,
    {
      productId: 1,
      label: 'Subscription',
      description: null,
      amountCents: 4_900,
      billing: 'monthly',
    },
  ],
  depositPercent: 50,
  details: null,
};
const input = {
  status: 'sold' as const,
  soldOn: '2026-12-22',
  depositPercent: 50,
  lines: [site],
  notes: null,
};
const dates = { issuedOn: '2026-12-22', validUntil: '2027-01-21' };

const newLead = (name: string) =>
  insertLead({
    name,
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'test',
  });

describe('ventes', () => {
  it('keeps the sale of a deleted client, without showing it to a salesperson', () => {
    const leadId = newLead('Studio');
    const id = createSale(leadId, 'Studio', input);
    trashLead(leadId, null);
    expect(getSale(id, null)).toMatchObject({ leadId: null, clientName: 'Studio' });
    restoreLead(leadId);
    expect(getSale(id, null).leadId).toBe(leadId);
    trashLead(leadId, null);
    eraseLead(leadId);
    expect(getSale(id, null)).toMatchObject({ leadId: null, clientName: 'Studio' });
    expect(listSales({ scope: 1 })).toEqual([]);
  });

  it('never gives out a quote number twice, even after the sale is deleted', () => {
    const leadId = newLead('Other');
    const first = createSale(leadId, 'Other', input);
    createQuote(first, dates, content);
    deleteSale(first);
    const second = createSale(leadId, 'Other', input);
    createQuote(second, dates, content);
    const numbers = db()
      .select({ number: saleQuotes.number })
      .from(saleQuotes)
      .orderBy(asc(saleQuotes.id))
      .all();
    expect(numbers).toEqual([{ number: 'D-2026-001' }, { number: 'D-2026-002' }]);
  });

  it('restarts the numbering every year', () => {
    expect(nextQuoteNumber(['D-2026-009', 'D-2026-010'], '2026')).toBe('D-2026-011');
    expect(nextQuoteNumber(['D-2026-010'], '2027')).toBe('D-2027-001');
  });
});

describe('buildQuoteHtml', () => {
  const html = buildQuoteHtml({ number: 'D-2026-001', ...dates, content }, '');

  it('escapes what is typed in', () => {
    expect(html).toContain('Site &lt;b&gt;');
    expect(html).not.toContain('Site <b>');
    expect(html).toContain('Three &lt;i&gt;pages');
  });

  it('separates the deposit, the balance and the subscription', () => {
    const text = html.replace(/[\u00a0\u202f]/g, ' ');
    expect(text).toContain('Acompte de 50 % à la commande, soit 245,00 €');
    expect(text).toContain('49,00 € / mois');
  });
});

describe('product fields', () => {
  const productId = createProduct({
    name: 'Refonte',
    description: null,
    priceMinCents: null,
    priceMaxCents: null,
    billing: 'once',
    fields: [
      { label: 'Link', type: 'link' },
      { label: 'Access', type: 'text' },
    ],
  });
  const fields = () => listProducts().find((product) => product.id === productId)!.fields;
  const [link, access] = fields() as [ProductField, ProductField];
  const parse = (body: unknown, current: SalesPlan | null = null) =>
    JSON.parse(parseSalesPlan(body, current) ?? 'null') as SalesPlan | null;

  it('normalizes a link and keeps the fields that were not sent', () => {
    const plan = parse({ productIds: [productId], values: { [link.id]: 'demo.pages.dev' } });
    expect(plan?.values).toEqual({ [link.id]: 'https://demo.pages.dev/' });
    expect(
      parse({ productIds: [productId], values: { [access.id]: 'admin' } }, plan)?.values,
    ).toEqual({ [link.id]: 'https://demo.pages.dev/', [access.id]: 'admin' });
    expect(parse({ productIds: [productId], values: { [link.id]: '' } }, plan)?.values).toBe(
      undefined,
    );
  });

  it('forgets the fields of a removed product and unknown fields', () => {
    const current = { productIds: [productId], values: { [access.id]: 'admin' } };
    const other = createProduct({
      name: 'Logo',
      description: null,
      priceMinCents: null,
      priceMaxCents: null,
      billing: 'once',
      fields: [],
    });
    expect(parse({ productIds: [other] }, current)).toEqual({ productIds: [other] });
    expect(parse({ productIds: [productId], values: { inconnu: 'x' } })?.values).toBe(undefined);
  });

  it('refuses a link that is not a web address', () => {
    const body = { productIds: [productId], values: { [link.id]: 'javascript:alert(1)' } };
    expect(() => parseSalesPlan(body, null)).toThrow('Invalid link');
  });

  it('keeps the id of a renamed field', () => {
    const product = listProducts().find(({ id }) => id === productId)!;
    updateProduct(productId, {
      ...product,
      fields: [{ ...link, label: 'Demo' }, access, { ...link, label: 'Copie' }],
    });
    const ids = fields().map((field) => field.id);
    expect(ids.slice(0, 2)).toEqual([link.id, access.id]);
    expect(new Set(ids).size).toBe(3);
  });
});
