/** Settings, keys, log, AI usage, modules and their files. */
import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  index,
  primaryKey,
  unique,
  check,
  integer,
  text,
  real,
} from 'drizzle-orm/sqlite-core';

import type { AuditAction } from '../../../shared/audit.js';
import type { AiProvider } from '../../../shared/types.js';
import { users } from './accounts.js';
import { leads } from './leads.js';

export const meta = sqliteTable('meta', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
  updated_at: text().notNull(),
});

export const apiKeys = sqliteTable('api_keys', {
  name: text().primaryKey(),
  value_enc: text().notNull(),
  hint: text().notNull(),
  updated_at: text().notNull(),
  user_id: integer().references(() => users.id, { onDelete: 'set null' }),
});

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    at: text().notNull(),
    user_id: integer(),
    user_name: text(),
    action: text().$type<AuditAction>().notNull(),
    lead_id: integer(),
    sale_id: integer(),
    subject: text(),
    detail_json: text(),
  },
  (table) => [index('audit_log_lead').on(table.lead_id)],
);

export const claudeUsage = sqliteTable(
  'claude_usage',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer().references(() => leads.id, { onDelete: 'set null' }),
    purpose: text().notNull(),
    model: text().notNull(),
    input_tokens: integer().notNull(),
    output_tokens: integer().notNull(),
    cache_write_tokens: integer().notNull(),
    cache_read_tokens: integer().notNull(),
    cost_usd: real().notNull(),
    cost_eur: real().notNull(),
    created_at: text().notNull(),
    /** Search of the find module */
    search_id: integer(),
    web_search_requests: integer().default(0).notNull(),
    provider: text().$type<AiProvider>().default('claude').notNull(),
  },
  (table) => [
    index('claude_usage_search').on(table.search_id),
    index('claude_usage_lead').on(table.lead_id),
    index('claude_usage_created').on(table.created_at),
  ],
);

export const modules = sqliteTable(
  'modules',
  {
    id: text().primaryKey(),
    source: text().$type<'code' | 'remote'>().notNull(),
    enabled: integer().default(0).notNull(),
    url: text(),
    secret: text(),
    manifest_json: text(),
    permissions_json: text(),
    updated_at: text().notNull(),
  },
  (table) => [
    check('modules_source', sql`source IN ('code', 'remote')`),
    check('modules_enabled', sql`enabled IN (0, 1)`),
    check(
      'modules_source_address',
      sql`source = 'code' OR (url IS NOT NULL AND secret IS NOT NULL AND manifest_json IS NOT NULL)`,
    ),
  ],
);

export const moduleMigrations = sqliteTable(
  'module_migrations',
  {
    module_id: text().notNull(),
    version: integer().notNull(),
    applied_at: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.module_id, table.version], name: 'module_migrations_pk' }),
  ],
);

export const moduleFiles = sqliteTable(
  'module_files',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    module_id: text().notNull(),
    lead_id: integer().references(() => leads.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    size: integer().notNull(),
    storage_key: text().notNull(),
    added_by: integer().references(() => users.id, { onDelete: 'set null' }),
    added_at: text().notNull(),
  },
  (table) => [
    index('idx_module_files_author').on(table.added_by),
    index('idx_module_files_lead').on(table.lead_id),
    index('idx_module_files_module').on(table.module_id, table.added_at),
    unique('module_files_storage_key_unique').on(table.storage_key),
  ],
);

export const schemaMigrations = sqliteTable('schema_migrations', {
  version: integer().primaryKey(),
  name: text().notNull(),
  applied_at: text().notNull(),
});
