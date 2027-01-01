/** Product catalog: what can be sold to a lead. Archived rather than deleted */
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import type { Product, ProductField } from '../../shared/sales.js';
import { ignoringCase } from './functions.js';
import { db, nowIso } from './index.js';
import { NotFoundError } from './leads.js';
import { products } from './schema/index.js';

export type ProductInput = Omit<Product, 'id' | 'archived' | 'fields'> & {
  /** Without `id`: new field */
  fields: (Omit<ProductField, 'id'> & { id?: string })[];
};

export function listProducts(): Product[] {
  const rows = db()
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      priceMinCents: products.price_min_cents,
      priceMaxCents: products.price_max_cents,
      billing: products.billing,
      archived: products.archived,
      fieldsJson: products.fields_json,
    })
    .from(products)
    .orderBy(products.archived, ignoringCase(products.name))
    .all();
  return rows.map(({ fieldsJson, ...row }) => ({
    ...row,
    archived: row.archived === 1,
    fields: JSON.parse(fieldsJson) as ProductField[],
  }));
}

/** An identifier is only reused if it already belongs to this product: never shared between two fields */
function fieldsJson(input: ProductInput, current: readonly ProductField[]): string {
  const known = new Set(current.map((field) => field.id));
  return JSON.stringify(
    input.fields.map(({ id, label, type }): ProductField => ({
      id: id && known.delete(id) ? id : randomUUID(),
      label,
      type,
    })),
  );
}

export function createProduct(input: ProductInput): number {
  const now = nowIso();
  return db()
    .insert(products)
    .values({
      name: input.name,
      description: input.description,
      price_min_cents: input.priceMinCents,
      price_max_cents: input.priceMaxCents,
      billing: input.billing,
      fields_json: fieldsJson(input, []),
      created_at: now,
      updated_at: now,
    })
    .returning({ id: products.id })
    .get().id;
}

export function updateProduct(id: number, input: ProductInput): void {
  const current = listProducts().find((product) => product.id === id);
  if (!current) throw new NotFoundError('Product not found');
  db()
    .update(products)
    .set({
      name: input.name,
      description: input.description,
      price_min_cents: input.priceMinCents,
      price_max_cents: input.priceMaxCents,
      billing: input.billing,
      fields_json: fieldsJson(input, current.fields),
      updated_at: nowIso(),
    })
    .where(eq(products.id, id))
    .run();
}

export function setProductArchived(id: number, archived: boolean): void {
  const result = db()
    .update(products)
    .set({ archived: Number(archived), updated_at: nowIso() })
    .where(eq(products.id, id))
    .run();
  if (!result.changes) throw new NotFoundError('Product not found');
}
