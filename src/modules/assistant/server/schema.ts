/** Conversations with the assistant. */
import { sql } from 'drizzle-orm';
import { sqliteTable, index, blob, check, integer, text, real } from 'drizzle-orm/sqlite-core';

import type { AiImageType } from '../../../sdk/shared.js';
import type { TurnState } from '../shared/assistant.js';
import { users } from '../../../sdk/database.js';

export const assistantConversations = sqliteTable(
  'assistant_conversations',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    user_id: integer()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [index('assistant_conversations_user').on(table.user_id, table.updated_at)],
);

export const assistantTurns = sqliteTable(
  'assistant_turns',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    conversation_id: integer()
      .notNull()
      .references(() => assistantConversations.id, { onDelete: 'cascade' }),
    question: text().notNull(),
    answer: text().default('').notNull(),
    steps_json: text().default('[]').notNull(),
    actions_json: text().default('[]').notNull(),
    state: text().$type<TurnState>().notNull(),
    error: text(),
    cost_usd: real().default(0).notNull(),
    created_at: text().notNull(),
    thinking: text().default('').notNull(),
  },
  (table) => [
    index('assistant_turns_conversation').on(table.conversation_id, table.id),
    check('assistant_turns_state', sql`state IN ('running', 'done', 'stopped', 'failed')`),
  ],
);

/** Shown with a question. Erased with the conversation. */
export const assistantImages = sqliteTable(
  'assistant_images',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    turn_id: integer()
      .notNull()
      .references(() => assistantTurns.id, { onDelete: 'cascade' }),
    type: text().$type<AiImageType>().notNull(),
    content: blob({ mode: 'buffer' }).notNull(),
  },
  (table) => [index('idx_assistant_images_turn').on(table.turn_id)],
);
