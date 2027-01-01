/** Accounts and their open sessions. */
import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  index,
  primaryKey,
  unique,
  check,
  integer,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

import type { UserRole } from '../../../shared/accounts.js';
import { mailboxes } from './outbox.js';

export const users = sqliteTable(
  'users',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    email: text().notNull(),
    password_hash: text().notNull(),
    role: text().$type<UserRole>().notNull(),
    active: integer().default(1).notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    last_login_at: text(),
    preferred_mailbox_id: integer().references((): AnySQLiteColumn => mailboxes.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    unique('users_email_unique').on(table.email),
    check('users_role', sql`role IN ('admin', 'sales')`),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    token_hash: text().primaryKey(),
    user_id: integer()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    created_at: text().notNull(),
    last_seen_at: text().notNull(),
    expires_at: text().notNull(),
    ip: text(),
    user_agent: text(),
  },
  (table) => [
    index('sessions_expires').on(table.expires_at),
    index('sessions_user').on(table.user_id),
  ],
);
