/** What the AI was asked for each module, and the files from before, to go back */
import { and, desc, eq, inArray } from 'drizzle-orm';

import {
  type AiImage,
  currentUserId,
  db,
  imagesByTurn,
  NotFoundError,
  nowIso,
  transaction,
} from '../../../sdk/server.js';

import type { AppFiles, AppQuestion, AppTurn } from '../shared/app.js';
import { builderImages, builderTurns } from './schema.js';

/** Without `before`: every file of the module, read only to go back */
const COLUMNS = {
  id: builderTurns.id,
  app_id: builderTurns.app_id,
  request: builderTurns.request,
  repair: builderTurns.repair,
  thinking: builderTurns.thinking,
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
const IMAGE = { type: builderImages.type, content: builderImages.content };
const imagesOf = ({ id: turnId, app_id: appId }: TurnRow): string[] =>
  db()
    .select({ id: builderImages.id })
    .from(builderImages)
    .where(eq(builderImages.turn_id, turnId))
    .orderBy(builderImages.id)
    .all()
    .map(({ id }) => `/api/modules/builder/apps/${appId}/images/${id}`);
const toTurn = (row: TurnRow): AppTurn => ({
  id: row.id,
  request: row.request,
  repair: row.repair === 1,
  images: imagesOf(row),
  thinking: row.thinking,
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
  {
    request,
    images,
    repair,
    before,
  }: { request: string; images: readonly AiImage[]; repair: boolean; before: AppFiles },
): number {
  return transaction(() => {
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
    if (images.length)
      db()
        .insert(builderImages)
        .values(images.map((image) => ({ turn_id: id, ...image })))
        .run();
    running.add(id);
    return id;
  });
}

/** The latest images of these requests: each one is paid for again every time it is shown */
export function latestImages(turnIds: readonly number[], limit: number): Map<number, AiImage[]> {
  const rows = db()
    .select({ turnId: builderImages.turn_id, ...IMAGE })
    .from(builderImages)
    .where(inArray(builderImages.turn_id, [...turnIds]))
    .orderBy(desc(builderImages.id))
    .limit(limit)
    .all();
  return imagesByTurn(rows);
}

export function readImage(appId: string, id: number): AiImage {
  const image = db()
    .select(IMAGE)
    .from(builderImages)
    .innerJoin(builderTurns, eq(builderTurns.id, builderImages.turn_id))
    .where(and(eq(builderImages.id, id), eq(builderTurns.app_id, appId)))
    .get();
  if (!image) throw new NotFoundError('Image not found');
  return image;
}

/** Null: the module was deleted during writing */
export function finishTurn(
  id: number,
  end: Pick<AppTurn, 'thinking' | 'answer' | 'steps' | 'questions' | 'state' | 'error' | 'costUsd'>,
): AppTurn | null {
  running.delete(id);
  const row = db()
    .update(builderTurns)
    .set({
      thinking: end.thinking,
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
