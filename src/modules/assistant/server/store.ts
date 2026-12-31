/** Conversations avec l'assistant : chaque compte ne voit que les siennes */
import { db, NotFoundError, nowIso, transaction } from '../../../sdk/server.js';
import type {
  AssistantAction,
  AssistantConversation,
  AssistantConversationDetail,
  AssistantTurn,
  ProposedAction,
  TurnState,
} from '../shared/assistant.js';

interface TurnRow {
  id: number;
  question: string;
  answer: string;
  steps_json: string;
  actions_json: string;
  state: TurnState;
  error: string | null;
  cost_usd: number;
  created_at: string;
}

/** Réponses en cours dans ce programme : une autre laissée « en cours » a été coupée par un redémarrage */
const running = new Set<number>();

/** Avant que chaque module dise ce qu'il sait faire, une dépense avait son action à elle */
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
          label: 'Noter une dépense',
          values: [
            { label: 'Nom de la dépense', value: name },
            { label: 'Montant', value: amountCents, format: 'money' },
            { label: 'Première échéance', value: startsOn, format: 'date' },
          ],
          to: '/m/expenses',
        },
      },
    };
  });

const toTurn = (row: TurnRow): AssistantTurn => ({
  id: row.id,
  question: row.question,
  answer: row.answer,
  steps: JSON.parse(row.steps_json) as string[],
  actions: actionsOf(row.actions_json),
  state: row.state === 'running' && !running.has(row.id) ? 'stopped' : row.state,
  error: row.error,
  costUsd: row.cost_usd,
  createdAt: row.created_at,
});

const SELECT = 'SELECT id, title, updated_at AS updatedAt FROM assistant_conversations';

export function listConversations(userId: number): AssistantConversation[] {
  return db()
    .prepare(
      `${SELECT} WHERE user_id = ? AND EXISTS
        (SELECT 1 FROM assistant_turns WHERE conversation_id = assistant_conversations.id)
        ORDER BY updated_at DESC, id DESC LIMIT 200`,
    )
    .all(userId) as unknown as AssistantConversation[];
}

function ownConversation(userId: number, id: number): AssistantConversation {
  const row = db().prepare(`${SELECT} WHERE id = ? AND user_id = ?`).get(id, userId) as
    AssistantConversation | undefined;
  if (!row) throw new NotFoundError('Conversation introuvable');
  return row;
}

export function getConversation(userId: number, id: number): AssistantConversationDetail {
  const conversation = ownConversation(userId, id);
  const turns = db()
    .prepare('SELECT * FROM assistant_turns WHERE conversation_id = ? ORDER BY id')
    .all(id) as unknown as TurnRow[];
  return { ...conversation, turns: turns.map(toTurn) };
}

const TITLE_MAX = 80;
export function createConversation(userId: number, question: string): AssistantConversation {
  const line = question.replace(/\s+/g, ' ').trim();
  const title = line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line;
  const now = nowIso();
  const { lastInsertRowid } = db()
    .prepare(
      'INSERT INTO assistant_conversations (user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?)',
    )
    .run(userId, title, now, now);
  return ownConversation(userId, Number(lastInsertRowid));
}

export function deleteConversation(userId: number, id: number): void {
  ownConversation(userId, id);
  db().prepare('DELETE FROM assistant_conversations WHERE id = ?').run(id);
}

export function startTurn(conversationId: number, question: string): number {
  return transaction(() => {
    const now = nowIso();
    const { lastInsertRowid } = db()
      .prepare(
        "INSERT INTO assistant_turns (conversation_id, question, state, created_at) VALUES (?, ?, 'running', ?)",
      )
      .run(conversationId, question, now);
    db()
      .prepare('UPDATE assistant_conversations SET updated_at = ? WHERE id = ?')
      .run(now, conversationId);
    const id = Number(lastInsertRowid);
    running.add(id);
    return id;
  });
}

const readTurn = (id: number) =>
  db().prepare('SELECT * FROM assistant_turns WHERE id = ?').get(id) as TurnRow | undefined;

/** Null : la conversation a été supprimée pendant la réponse */
export function finishTurn(
  id: number,
  end: Pick<AssistantTurn, 'answer' | 'steps' | 'actions' | 'error' | 'costUsd'> & {
    state: Exclude<TurnState, 'running'>;
  },
): AssistantTurn | null {
  running.delete(id);
  db()
    .prepare(
      `UPDATE assistant_turns SET answer = ?, steps_json = ?, actions_json = ?, state = ?, error = ?, cost_usd = ?
       WHERE id = ?`,
    )
    .run(
      end.answer,
      JSON.stringify(end.steps),
      JSON.stringify(end.actions),
      end.state,
      end.error,
      end.costUsd,
      id,
    );
  const row = readTurn(id);
  return row ? toTurn(row) : null;
}

/** Ce qu'une action proposée est devenue */
export function settleAction(
  userId: number,
  turnId: number,
  index: number,
  result: Pick<ProposedAction, 'state' | 'outcome' | 'to'>,
): void {
  const row = db()
    .prepare(
      `SELECT actions_json FROM assistant_turns WHERE id = ? AND conversation_id IN
        (SELECT id FROM assistant_conversations WHERE user_id = ?)`,
    )
    .get(turnId, userId) as { actions_json: string } | undefined;
  const actions = row ? actionsOf(row.actions_json) : [];
  const current = actions[index];
  if (!current) throw new NotFoundError('Action introuvable');
  actions[index] = { action: current.action, ...result };
  db()
    .prepare('UPDATE assistant_turns SET actions_json = ? WHERE id = ?')
    .run(JSON.stringify(actions), turnId);
}
