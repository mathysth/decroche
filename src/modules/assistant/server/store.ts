/** Conversations with the assistant: each account sees only its own */
import { and, desc, eq, exists, inArray } from 'drizzle-orm';

import {
  type AiImage,
  db,
  imagesByTurn,
  NotFoundError,
  nowIso,
  transaction,
} from '../../../sdk/server.js';
import type {
  AssistantAction,
  AssistantConversation,
  AssistantConversationDetail,
  AssistantTurn,
  ProposedAction,
  TurnState,
} from '../shared/assistant.js';
import { assistantConversations, assistantImages, assistantTurns } from './schema.js';

/** Answers in progress in this program: any other one left “in progress” was cut off by a restart */
const running = new Set<number>();

/** Before each module declared what it can do, an expense had its own action */
interface OldExpense {
  type: 'add_expense';
  name: string;
  amountCents: number;
  frequency: string;
  startsOn: string;
  endsOn: string | null;
}
const actionsOf = (json: string): ProposedAction[] =>
  (
    JSON.parse(json) as (Omit<ProposedAction, 'action'> & {
      action: AssistantAction | OldExpense;
    })[]
  ).map(({ action, ...rest }) => {
    if (action.type !== 'add_expense') return { ...rest, action };
    const { name, amountCents, frequency, startsOn, endsOn } = action;
    return {
      ...rest,
      action: {
        type: 'module',
        module: 'expenses',
        action: 'add',
        input: { name, amountCents, frequency, startsOn, ...(endsOn ? { endsOn } : {}) },
        card: {
          label: 'Log an expense',
          values: [
            { label: 'Expense name', value: name },
            { label: 'Amount', value: amountCents, format: 'money' },
            { label: 'First payment date', value: startsOn, format: 'date' },
          ],
          to: '/m/expenses',
        },
      },
    };
  });

const IMAGE = { type: assistantImages.type, content: assistantImages.content };
const imagesOf = (turnId: number): string[] =>
  db()
    .select({ id: assistantImages.id })
    .from(assistantImages)
    .where(eq(assistantImages.turn_id, turnId))
    .orderBy(assistantImages.id)
    .all()
    .map(({ id }) => `/api/modules/assistant/images/${id}`);

const toTurn = (row: typeof assistantTurns.$inferSelect): AssistantTurn => ({
  id: row.id,
  question: row.question,
  images: imagesOf(row.id),
  thinking: row.thinking,
  answer: row.answer,
  steps: JSON.parse(row.steps_json) as string[],
  actions: actionsOf(row.actions_json),
  state: row.state === 'running' && !running.has(row.id) ? 'stopped' : row.state,
  error: row.error,
  costUsd: row.cost_usd,
  createdAt: row.created_at,
});

const CONVERSATION = {
  id: assistantConversations.id,
  title: assistantConversations.title,
  updatedAt: assistantConversations.updated_at,
};

export function listConversations(userId: number): AssistantConversation[] {
  const turns = db()
    .select({ id: assistantTurns.id })
    .from(assistantTurns)
    .where(eq(assistantTurns.conversation_id, assistantConversations.id));
  return db()
    .select(CONVERSATION)
    .from(assistantConversations)
    .where(and(eq(assistantConversations.user_id, userId), exists(turns)))
    .orderBy(desc(assistantConversations.updated_at), desc(assistantConversations.id))
    .limit(200)
    .all();
}

function ownConversation(userId: number, id: number): AssistantConversation {
  const row = db()
    .select(CONVERSATION)
    .from(assistantConversations)
    .where(and(eq(assistantConversations.id, id), eq(assistantConversations.user_id, userId)))
    .get();
  if (!row) throw new NotFoundError('Conversation not found');
  return row;
}

export function getConversation(userId: number, id: number): AssistantConversationDetail {
  const conversation = ownConversation(userId, id);
  const turns = db()
    .select()
    .from(assistantTurns)
    .where(eq(assistantTurns.conversation_id, id))
    .orderBy(assistantTurns.id)
    .all();
  return { ...conversation, turns: turns.map(toTurn) };
}

const TITLE_MAX = 80;
export function createConversation(userId: number, question: string): AssistantConversation {
  const line = question.replace(/\s+/g, ' ').trim();
  const title = line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line;
  const now = nowIso();
  return db()
    .insert(assistantConversations)
    .values({ user_id: userId, title: title || 'Image', created_at: now, updated_at: now })
    .returning(CONVERSATION)
    .get();
}

export function deleteConversation(userId: number, id: number): void {
  ownConversation(userId, id);
  db().delete(assistantConversations).where(eq(assistantConversations.id, id)).run();
}

export function startTurn(
  conversationId: number,
  question: string,
  images: readonly AiImage[],
): number {
  return transaction(() => {
    const now = nowIso();
    const { id } = db()
      .insert(assistantTurns)
      .values({ conversation_id: conversationId, question, state: 'running', created_at: now })
      .returning({ id: assistantTurns.id })
      .get();
    if (images.length)
      db()
        .insert(assistantImages)
        .values(images.map((image) => ({ turn_id: id, ...image })))
        .run();
    db()
      .update(assistantConversations)
      .set({ updated_at: now })
      .where(eq(assistantConversations.id, conversationId))
      .run();
    running.add(id);
    return id;
  });
}

/** Null: the conversation was deleted during the answer */
export function finishTurn(
  id: number,
  end: Pick<AssistantTurn, 'thinking' | 'answer' | 'steps' | 'actions' | 'error' | 'costUsd'> & {
    state: Exclude<TurnState, 'running'>;
  },
): AssistantTurn | null {
  running.delete(id);
  const row = db()
    .update(assistantTurns)
    .set({
      thinking: end.thinking,
      answer: end.answer,
      steps_json: JSON.stringify(end.steps),
      actions_json: JSON.stringify(end.actions),
      state: end.state,
      error: end.error,
      cost_usd: end.costUsd,
    })
    .where(eq(assistantTurns.id, id))
    .returning()
    .get();
  return row ? toTurn(row) : null;
}

/** The latest images of these exchanges: each one is paid for again every time it is shown */
export function latestImages(turnIds: readonly number[], limit: number): Map<number, AiImage[]> {
  const rows = db()
    .select({ turnId: assistantImages.turn_id, ...IMAGE })
    .from(assistantImages)
    .where(inArray(assistantImages.turn_id, [...turnIds]))
    .orderBy(desc(assistantImages.id))
    .limit(limit)
    .all();
  return imagesByTurn(rows);
}

export function readImage(userId: number, id: number): AiImage {
  const image = db()
    .select(IMAGE)
    .from(assistantImages)
    .innerJoin(assistantTurns, eq(assistantTurns.id, assistantImages.turn_id))
    .innerJoin(
      assistantConversations,
      eq(assistantConversations.id, assistantTurns.conversation_id),
    )
    .where(and(eq(assistantImages.id, id), eq(assistantConversations.user_id, userId)))
    .get();
  if (!image) throw new NotFoundError('Image not found');
  return image;
}

/** What became of a proposed action */
export function settleAction(
  userId: number,
  turnId: number,
  index: number,
  result: Pick<ProposedAction, 'state' | 'outcome' | 'to'>,
): void {
  const theirs = db()
    .select({ id: assistantConversations.id })
    .from(assistantConversations)
    .where(eq(assistantConversations.user_id, userId));
  const row = db()
    .select({ actions_json: assistantTurns.actions_json })
    .from(assistantTurns)
    .where(and(eq(assistantTurns.id, turnId), inArray(assistantTurns.conversation_id, theirs)))
    .get();
  const actions = row ? actionsOf(row.actions_json) : [];
  const current = actions[index];
  if (!current) throw new NotFoundError('Action not found');
  actions[index] = { action: current.action, ...result };
  db()
    .update(assistantTurns)
    .set({ actions_json: JSON.stringify(actions) })
    .where(eq(assistantTurns.id, turnId))
    .run();
}
