/** Modules written here: files, versions, entries, secrets, conversations and logs. */
import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  index,
  blob,
  primaryKey,
  check,
  integer,
  text,
  real,
} from 'drizzle-orm/sqlite-core';

import type { AiImageType } from '../../../sdk/shared.js';
import type { LogLine, TurnState } from '../shared/app.js';
import { leads, sales, users } from '../../../sdk/database.js';

export const builderApps = sqliteTable(
  'builder_apps',
  {
    id: text().primaryKey(),
    /** Draft: path → content */
    files: text().notNull(),
    revision: integer().default(1).notNull(),
    /** NULL: never published */
    live_version: integer(),
    /** Permissions and sites accepted by an administrator */
    granted: text().default('{"permissions":[],"hosts":[]}').notNull(),
    created_by: integer().references(() => users.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    shipped_hash: text(),
  },
  () => [
    check('builder_apps_files', sql`json_valid(files)`),
    check('builder_apps_granted', sql`json_valid(granted)`),
  ],
);

export const builderVersions = sqliteTable(
  'builder_versions',
  {
    app_id: text()
      .notNull()
      .references(() => builderApps.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    files: text().notNull(),
    /** Compiled when published: nothing is recompiled when someone opens the module */
    built: text().notNull(),
    note: text().default('').notNull(),
    created_by: integer().references(() => users.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.app_id, table.version], name: 'builder_versions_pk' }),
    check('builder_versions_files', sql`json_valid(files)`),
    check('builder_versions_built', sql`json_valid(built)`),
  ],
);

export const builderRecords = sqliteTable(
  'builder_records',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    app_id: text()
      .notNull()
      .references(() => builderApps.id, { onDelete: 'cascade' }),
    collection: text().notNull(),
    /** The client the entry is about: a salesperson only reads those of their own clients */
    lead_id: integer().references(() => leads.id, { onDelete: 'cascade' }),
    data: text().notNull(),
    created_by: integer().references(() => users.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    /** Erased with the sale */
    sale_id: integer().references(() => sales.id, { onDelete: 'cascade' }),
  },
  (table) => [
    index('idx_builder_records_sale').on(table.sale_id),
    index('idx_builder_records_author').on(table.created_by),
    index('idx_builder_records_lead').on(table.lead_id),
    index('idx_builder_records_app').on(table.app_id, table.collection, table.id),
    check('builder_records_data', sql`json_valid(data)`),
  ],
);

export const builderSecrets = sqliteTable(
  'builder_secrets',
  {
    app_id: text()
      .notNull()
      .references(() => builderApps.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    sealed: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.app_id, table.name], name: 'builder_secrets_pk' })],
);

export const builderTurns = sqliteTable(
  'builder_turns',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    app_id: text()
      .notNull()
      .references(() => builderApps.id, { onDelete: 'cascade' }),
    request: text().notNull(),
    repair: integer().default(0).notNull(),
    answer: text().default('').notNull(),
    steps: text().default('[]').notNull(),
    /** Files from before the request: to go back */
    before: text().notNull(),
    state: text().$type<TurnState>().default('running').notNull(),
    error: text(),
    cost_usd: real().default(0).notNull(),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    /** What the AI asked before going on */
    questions: text().default('[]').notNull(),
    thinking: text().default('').notNull(),
  },
  (table) => [
    index('idx_builder_turns_user').on(table.user_id),
    index('idx_builder_turns_app').on(table.app_id, table.id),
    check('builder_turns_steps', sql`json_valid(steps)`),
    check('builder_turns_before', sql`json_valid(before)`),
    check('builder_turns_questions', sql`json_valid(questions)`),
  ],
);

/** Shown with a request. Erased with the module. */
export const builderImages = sqliteTable(
  'builder_images',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    turn_id: integer()
      .notNull()
      .references(() => builderTurns.id, { onDelete: 'cascade' }),
    type: text().$type<AiImageType>().notNull(),
    content: blob({ mode: 'buffer' }).notNull(),
  },
  (table) => [index('idx_builder_images_turn').on(table.turn_id)],
);

export const builderLogs = sqliteTable(
  'builder_logs',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    app_id: text()
      .notNull()
      .references(() => builderApps.id, { onDelete: 'cascade' }),
    at: text().notNull(),
    level: text().$type<LogLine['level']>().notNull(),
    text: text().notNull(),
  },
  (table) => [index('idx_builder_logs_app').on(table.app_id, table.id)],
);
