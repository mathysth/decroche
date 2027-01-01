/** Ce qu'on a demandé à l'IA pour chaque module, et les fichiers d'avant, pour revenir en arrière */
import { currentUserId, db, NotFoundError, nowIso } from '../../../sdk/server.js';

import type { AppFiles, AppQuestion, AppTurn, TurnState } from '../shared/app.js';

interface TurnRow {
  id: number;
  request: string;
  repair: number;
  answer: string;
  steps: string;
  questions: string;
  state: TurnState;
  error: string | null;
  cost_usd: number;
  created_at: string;
}
const COLUMNS = 'id, request, repair, answer, steps, questions, state, error, cost_usd, created_at';

/** Demandes en cours dans ce programme : une autre laissée « en cours » a été coupée par un redémarrage */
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
  (
    db()
      .prepare(`SELECT ${COLUMNS} FROM builder_turns WHERE app_id = ? ORDER BY id`)
      .all(appId) as unknown as TurnRow[]
  ).map(toTurn);

export function startTurn(
  appId: string,
  { request, repair, before }: { request: string; repair: boolean; before: AppFiles },
): number {
  const { lastInsertRowid } = db()
    .prepare(
      'INSERT INTO builder_turns (app_id, request, repair, before, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(appId, request, Number(repair), JSON.stringify(before), currentUserId(), nowIso());
  const id = Number(lastInsertRowid);
  running.add(id);
  return id;
}

/** Null : le module a été supprimé pendant l'écriture */
export function finishTurn(
  id: number,
  end: Pick<AppTurn, 'answer' | 'steps' | 'questions' | 'state' | 'error' | 'costUsd'>,
): AppTurn | null {
  running.delete(id);
  db()
    .prepare(
      'UPDATE builder_turns SET answer = ?, steps = ?, questions = ?, state = ?, error = ?, cost_usd = ? WHERE id = ?',
    )
    .run(
      end.answer,
      JSON.stringify(end.steps),
      JSON.stringify(end.questions),
      end.state,
      end.error,
      end.costUsd,
      id,
    );
  const row = db().prepare(`SELECT ${COLUMNS} FROM builder_turns WHERE id = ?`).get(id);
  return row ? toTurn(row as unknown as TurnRow) : null;
}

/** Les fichiers tels qu'ils étaient avant cette demande */
export function filesBefore(appId: string, turnId: number): AppFiles {
  const row = db()
    .prepare('SELECT before FROM builder_turns WHERE id = ? AND app_id = ?')
    .get(turnId, appId) as { before: string } | undefined;
  if (!row) throw new NotFoundError('Demande introuvable');
  return JSON.parse(row.before) as AppFiles;
}
