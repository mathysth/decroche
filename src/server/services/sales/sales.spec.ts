import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-sales-'));
});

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
import { parseSalesPlan } from '../../routes/sales.js';
import { buildQuoteHtml } from './quote-html.js';

const site: SaleLine = {
  productId: 2,
  label: 'Site <b>',
  description: 'Trois <i>pages',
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
      label: 'Abonnement',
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
  it('garde la vente d’un prospect supprimé, sans la montrer à un commercial', () => {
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

  it('ne redonne jamais un numéro de devis, même après suppression de la vente', () => {
    const leadId = newLead('Autre');
    const first = createSale(leadId, 'Autre', input);
    createQuote(first, dates, content);
    deleteSale(first);
    const second = createSale(leadId, 'Autre', input);
    createQuote(second, dates, content);
    const numbers = db().prepare('SELECT number FROM sale_quotes ORDER BY id').all();
    expect(numbers).toEqual([{ number: 'D-2026-001' }, { number: 'D-2026-002' }]);
  });

  it('recommence la numérotation chaque année', () => {
    expect(nextQuoteNumber(['D-2026-009', 'D-2026-010'], '2026')).toBe('D-2026-011');
    expect(nextQuoteNumber(['D-2026-010'], '2027')).toBe('D-2027-001');
  });
});

describe('buildQuoteHtml', () => {
  const html = buildQuoteHtml({ number: 'D-2026-001', ...dates, content }, '');

  it('échappe ce qui est saisi', () => {
    expect(html).toContain('Site &lt;b&gt;');
    expect(html).not.toContain('Site <b>');
    expect(html).toContain('Trois &lt;i&gt;pages');
  });

  it('sépare l’acompte, le solde et l’abonnement', () => {
    const text = html.replace(/[\u00a0\u202f]/g, ' ');
    expect(text).toContain('Acompte de 50 % à la commande, soit 245,00 €');
    expect(text).toContain('49,00 € / mois');
  });
});

describe('champs des produits', () => {
  const productId = createProduct({
    name: 'Refonte',
    description: null,
    priceMinCents: null,
    priceMaxCents: null,
    billing: 'once',
    fields: [
      { label: 'Lien', type: 'link' },
      { label: 'Accès', type: 'text' },
    ],
  });
  const fields = () => listProducts().find((product) => product.id === productId)!.fields;
  const [link, access] = fields() as [ProductField, ProductField];
  const parse = (body: unknown, current: SalesPlan | null = null) =>
    JSON.parse(parseSalesPlan(body, current) ?? 'null') as SalesPlan | null;

  it('normalise un lien et garde les champs non envoyés', () => {
    const plan = parse({ productIds: [productId], values: { [link.id]: 'demo.pages.dev' } });
    expect(plan?.values).toEqual({ [link.id]: 'https://demo.pages.dev/' });
    expect(
      parse({ productIds: [productId], values: { [access.id]: 'admin' } }, plan)?.values,
    ).toEqual({ [link.id]: 'https://demo.pages.dev/', [access.id]: 'admin' });
    expect(parse({ productIds: [productId], values: { [link.id]: '' } }, plan)?.values).toBe(
      undefined,
    );
  });

  it('oublie les champs d’un produit retiré et les champs inconnus', () => {
    const current = { productIds: [productId], values: { [access.id]: 'admin' } };
    expect(parse({ productIds: [1] }, current)).toEqual({ productIds: [1] });
    expect(parse({ productIds: [productId], values: { inconnu: 'x' } })?.values).toBe(undefined);
  });

  it('refuse un lien qui n’est pas une adresse web', () => {
    const body = { productIds: [productId], values: { [link.id]: 'javascript:alert(1)' } };
    expect(() => parseSalesPlan(body, null)).toThrow('Lien invalide');
  });

  it('garde l’identifiant d’un champ renommé', () => {
    const product = listProducts().find(({ id }) => id === productId)!;
    updateProduct(productId, {
      ...product,
      fields: [{ ...link, label: 'Démo' }, access, { ...link, label: 'Copie' }],
    });
    const ids = fields().map((field) => field.id);
    expect(ids.slice(0, 2)).toEqual([link.id, access.id]);
    expect(new Set(ids).size).toBe(3);
  });
});
