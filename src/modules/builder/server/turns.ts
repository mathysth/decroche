/** What the AI was asked for each module, and the files from before, to go back */
import { and, eq } from 'drizzle-orm';

import { currentUserId, db, NotFoundError, nowIso } from '../../../sdk/server.js';

import type { AppFiles, AppQuestion, AppTurn } from '../shared/app.js';
import { builderTurns } from './schema.js';

/** Without `before`: every file of the module, read only to go back */
const COLUMNS = {
  id: builderTurns.id,
  request: builderTurns.request,
  repair: builderTurns.repair,
  answer: builderTurns.answer,
  steps: builderTurns.steps,
  questions: builderTurns.questions,
  state: builderTurns.state,
  error: builderTurns.error,
  cost_usd: builderTurns.cost_usd,
  created_at: builderTurns.created_at,
};
type TurnRow = Pick<typeof builderTurns.$inferSelect, keyof typeof COLUMNS>;

/** Requests in progress in this program: any other one left “in progress” was cut off by a restart */
const running = new Set<number>();
const toTurn = (row: TurnRow): AppTurn => ({
  id: row.id,
  request: row.request,
  repair: row.repair === 1,
  answer: row.answer,
  steps: JSON.parse(row.steps) as string[],
  questions: JSON.parse(row.questions) as AppQuestion[],
  state: row.state === 'running' && !running.has(row.id) ? 'stopped' : row.state,
  error: row.error,
  costUsd: row.cost_usd,
  at: row.created_at,
});

export const listTurns = (appId: string): AppTurn[] =>
  db()
    .select(COLUMNS)
    .from(builderTurns)
    .where(eq(builderTurns.app_id, appId))
    .orderBy(builderTurns.id)
    .all()
    .map(toTurn);

export function startTurn(
  appId: string,
  { request, repair, before }: { request: string; repair: boolean; before: AppFiles },
): number {
  const { id } = db()
    .insert(builderTurns)
    .values({
      app_id: appId,
      request,
      repair: Number(repair),
      before: JSON.stringify(before),
      user_id: currentUserId(),
      created_at: nowIso(),
    })
    .returning({ id: builderTurns.id })
    .get();
  running.add(id);
  return id;
}

/** Null: the module was deleted during writing */
export function finishTurn(
  id: number,
  end: Pick<AppTurn, 'answer' | 'steps' | 'questions' | 'state' | 'error' | 'costUsd'>,
): AppTurn | null {
  running.delete(id);
  const row = db()
    .update(builderTurns)
    .set({
      answer: end.answer,
      steps: JSON.stringify(end.steps),
      questions: JSON.stringify(end.questions),
      state: end.state,
      error: end.error,
      cost_usd: end.costUsd,
    })
    .where(eq(builderTurns.id, id))
    .returning(COLUMNS)
    .get();
  return row ? toTurn(row) : null;
}

/** The files as they were before this request */
export function filesBefore(appId: string, turnId: number): AppFiles {
  const row = db()
    .select({ before: builderTurns.before })
    .from(builderTurns)
    .where(and(eq(builderTurns.id, turnId), eq(builderTurns.app_id, appId)))
    .get();
  if (!row) throw new NotFoundError('Request not found');
  return JSON.parse(row.before) as AppFiles;
}
