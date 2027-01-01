/** The assistant: its conversations, private to each account, and its answers sent as they are written */
import { setTimeout } from 'node:timers/promises';

import {
  AiImages,
  createRouter,
  z,
  assertBudgetAvailable,
  assertLeadAccess,
  assertLeadsAccess,
  BadRequestError,
  createView,
  currentUser,
  dayKey,
  EMPTY_FILTERS,
  getLeadRow,
  idParam,
  listViews,
  nowIso,
  parseBody,
  salesScope,
  sendImage,
  toSummary,
  UnauthorizedError,
} from '../../../sdk/server.js';

import { ACTION_STATES, QUESTION_MAX, type AssistantEvent } from '../shared/assistant.js';
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  readImage,
  settleAction,
  startTurn,
} from './store.js';
import { answer } from './answer.js';
import { findModuleAction, moduleCard } from './tools.js';

export const routes = createRouter();

function account() {
  const user = currentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/** Empty when an image says it all */
const Question = z.string().trim().max(QUESTION_MAX);
const TimeZone = z
  .string()
  .max(60)
  .refine((zone) => {
    try {
      dayKey(new Date(), zone);
      return true;
    } catch {
      return false;
    }
  }, 'Unknown time zone');

routes.get('/conversations', (_req, res) => {
  res.json(listConversations(account().id));
});

routes.post('/conversations', (req, res) => {
  const { question } = parseBody(z.object({ question: Question }), req.body);
  res.json(createConversation(account().id, question));
});

routes.get('/conversations/:id', (req, res) => {
  res.json(getConversation(account().id, idParam(req)));
});

routes.delete('/conversations/:id', (req, res) => {
  deleteConversation(account().id, idParam(req));
  res.json(listConversations(account().id));
});

routes.get('/images/:id', (req, res) => {
  sendImage(res, readImage(account().id, idParam(req)));
});

/** Accounts the assistant is answering: one question at a time */
const busy = new Set<number>();

routes.post('/conversations/:id/ask', async (req, res) => {
  const user = account();
  const body = parseBody(
    z
      .object({
        question: Question,
        images: AiImages,
        leadId: z.number().int().positive().nullable(),
        language: z.enum(['fr', 'en']),
        timeZone: TimeZone,
      })
      .refine(({ question, images }) => question || images.length, 'Write your question.'),
    req.body,
  );
  const { id: conversationId, turns } = getConversation(user.id, idParam(req));
  let client: { id: number; name: string } | null = null;
  if (body.leadId !== null) {
    assertLeadAccess(body.leadId);
    const { id, name, website } = toSummary(getLeadRow(body.leadId));
    client = { id, name: name ?? website ?? `Client ${id}` };
  }
  assertBudgetAvailable();
  // The one just stopped takes a moment to finish
  for (let wait = 0; busy.has(user.id) && wait < 20; wait += 1) await setTimeout(100);
  if (busy.has(user.id))
    throw new BadRequestError(
      'I’m already answering a question. Wait for it to finish, or stop it.',
    );

  busy.add(user.id);
  const stop = new AbortController();
  // Tab closed or “Stop” button: we don't pay for the rest
  res.on('close', () => stop.abort());
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
  });
  const send = (event: AssistantEvent) => {
    if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  // While it thinks, nothing is written: with no sign of life, a proxy could cut the connection
  const alive = setInterval(() => res.write(': ok\n\n'), 15_000);
  try {
    const turnId = startTurn(conversationId, body.question, body.images);
    send({ type: 'start', turnId });
    await answer({
      turnId,
      question: body.question,
      images: body.images,
      past: turns,
      context: {
        user,
        scope: salesScope(),
        client,
        language: body.language,
        timeZone: body.timeZone,
      },
      signal: stop.signal,
      send,
    });
  } catch (error) {
    // The answer has started: there is no HTTP status left to give. The UI reloads the conversation.
    console.error('[assistant]', error);
  } finally {
    clearInterval(alive);
    busy.delete(user.id);
    res.end();
  }
});

routes.patch('/turns/:id/actions/:index', (req, res) => {
  const { index } = parseBody(
    z.object({ index: z.coerce.number().int().min(0).max(50) }),
    req.params,
  );
  const result = parseBody(
    z.object({
      state: z.enum(ACTION_STATES),
      outcome: z.string().max(1000).optional(),
      to: z.string().max(200).startsWith('/').optional(),
    }),
    req.body,
  );
  settleAction(account().id, idParam(req), index, result);
  res.json({ ok: true });
});

/** A module's action, accepted with one click: it runs with the person's account */
routes.post('/actions/run', async (req, res) => {
  const { module, action, input } = parseBody(
    z.object({
      module: z.string().max(60),
      action: z.string().max(60),
      input: z.record(z.string().max(60), z.union([z.string(), z.number(), z.boolean()])),
    }),
    req.body,
  );
  const wanted = { type: 'module', module, action, input } as const;
  const admin = account().role === 'admin';
  moduleCard(wanted, admin);
  await findModuleAction(wanted, admin).run(input);
  res.json({ ok: true });
});

/** “Keep the list”: those clients, like a search in the records */
routes.post('/lists', (req, res) => {
  const { name, clients } = parseBody(
    z.object({
      name: z.string().trim().min(1).max(60),
      clients: z
        .array(z.object({ id: z.number().int().positive(), reason: z.string().max(250) }))
        .min(1)
        .max(500),
    }),
    req.body,
  );
  assertLeadsAccess(clients.map(({ id }) => id));
  const user = account();
  const view = createView(user.id, {
    name,
    filters: EMPTY_FILTERS,
    ai: {
      query: name,
      mode: 'records',
      at: nowIso(),
      matches: clients,
      reviewed: clients.length,
      available: clients.length,
    },
  });
  res.json({ view, views: listViews(user.id) });
});
