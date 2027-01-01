/** Products, sales, payments, quotes and signed documents. */
import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  index,
  primaryKey,
  unique,
  check,
  integer,
  text,
  blob,
} from 'drizzle-orm/sqlite-core';

import type { Billing, SaleStatus } from '../../../shared/sales.js';
import { users } from './accounts.js';
import { leads } from './leads.js';

export const products = sqliteTable('products', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  description: text(),
  price_min_cents: integer(),
  price_max_cents: integer(),
  billing: text().$type<Billing>().notNull(),
  archived: integer().default(0).notNull(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
  fields_json: text().default('[]').notNull(),
});

export const sales = sqliteTable(
  'sales',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer().references(() => leads.id, { onDelete: 'set null' }),
    client_name: text().notNull(),
    status: text().$type<SaleStatus>().notNull(),
    sold_on: text(),
    deposit_percent: integer().default(0).notNull(),
    lines: text().notNull(),
    notes: text(),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [index('sales_lead').on(table.lead_id)],
);

export const salePayments = sqliteTable(
  'sale_payments',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    sale_id: integer()
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    amount_cents: integer().notNull(),
    recurring: integer().default(0).notNull(),
    paid_on: text().notNull(),
    note: text(),
    created_at: text().notNull(),
  },
  (table) => [index('sale_payments_sale').on(table.sale_id)],
);

export const salePlans = sqliteTable(
  'sale_plans',
  {
    sale_id: integer()
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    module_id: text().notNull(),
    plan: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sale_id, table.module_id], name: 'sale_plans_pk' }),
    check('sale_plans_plan', sql`json_valid(plan)`),
  ],
);

export const saleQuotes = sqliteTable(
  'sale_quotes',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    sale_id: integer().references(() => sales.id, { onDelete: 'set null' }),
    number: text().notNull(),
    issued_on: text().notNull(),
    valid_until: text().notNull(),
    content: text().notNull(),
    created_at: text().notNull(),
  },
  (table) => [
    index('sale_quotes_sale').on(table.sale_id),
    unique('sale_quotes_number_unique').on(table.number),
  ],
);

export const signedSaleDocuments = sqliteTable(
  'signed_sale_documents',
  {
    id: integer().primaryKey(),
    quote_id: integer().references(() => saleQuotes.id, { onDelete: 'cascade' }),
    /** Sale of a contract, from before contracts became a module */
    contract_sale_id: integer(),
    pdf: blob({ mode: 'buffer' }).notNull(),
    uploaded_at: text().notNull(),
  },
  (table) => [
    unique('signed_sale_documents_quote_id_unique').on(table.quote_id),
    unique('signed_sale_documents_contract_sale_id_unique').on(table.contract_sale_id),
    check('signed_sale_documents_quote_id', sql`(quote_id IS NULL) != (contract_sale_id IS NULL)`),
  ],
);
