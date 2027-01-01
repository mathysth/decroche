/** Product catalog: what can be sold to a lead. Archived rather than deleted */
import { randomUUID } from 'node:crypto';

import type { Billing, Product, ProductField } from '../../shared/sales.js';
import { db, nowIso } from './index.js';
import { NotFoundError } from './leads.js';

export type ProductInput = Omit<Product, 'id' | 'archived' | 'fields'> & {
  /** Without `id`: new field */
  fields: (Omit<ProductField, 'id'> & { id?: string })[];
};

export function listProducts(): Product[] {
  const rows = db()
    .prepare(
      `SELECT id, name, description, price_min_cents AS priceMinCents, price_max_cents AS priceMaxCents,
              billing, archived, fields_json AS fieldsJson
       FROM products ORDER BY archived, name COLLATE NOCASE`,
    )
    .all() as unknown as (Omit<Product, 'archived' | 'billing' | 'fields'> & {
    billing: Billing;
    archived: number;
    fieldsJson: string;
  })[];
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
  const result = db()
    .prepare(
      `INSERT INTO products (name, description, price_min_cents, price_max_cents, billing, fields_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.name,
      input.description,
      input.priceMinCents,
      input.priceMaxCents,
      input.billing,
      fieldsJson(input, []),
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function updateProduct(id: number, input: ProductInput): void {
  const current = listProducts().find((product) => product.id === id);
  if (!current) throw new NotFoundError('Produit introuvable');
  db()
    .prepare(
      `UPDATE products SET name = ?, description = ?, price_min_cents = ?, price_max_cents = ?, billing = ?,
              fields_json = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      input.name,
      input.description,
      input.priceMinCents,
      input.priceMaxCents,
      input.billing,
      fieldsJson(input, current.fields),
      nowIso(),
      id,
    );
}

export function setProductArchived(id: number, archived: boolean): void {
  const result = db()
    .prepare('UPDATE products SET archived = ?, updated_at = ? WHERE id = ?')
    .run(Number(archived), nowIso(), id);
  if (!result.changes) throw new NotFoundError('Produit introuvable');
}
