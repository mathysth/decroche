/**
 * Module builder routes. Everyone opens a live module and calls the core through it, with their own rights; writing,
 * trying and publishing are reserved for administrators.
 */
import { setTimeout } from 'node:timers/promises';
import { raw, type Request, type Response } from 'express';

import {
  addFile,
  AiImages,
  assertBudgetAvailable,
  assertMayAdd,
  BadRequestError,
  claudeConfigured,
  createRouter,
  FILE_BYTES,
  NotFoundError,
  parseBody,
  parseId,
  readAttachment,
  readFile,
  requireAdmin,
  sendImage,
  setModuleEnabled,
  z,
} from '../../../sdk/server.js';

import { LIMITS, type AppExport, type AppFiles, type BuildEvent } from '../shared/app.js';
import {
  acceptGrant,
  compiledDraft,
  createApp,
  deleteApp,
  draftCode,
  publishApp,
  readDraft,
  summaries,
  writeDraft,
} from './apps.js';
import { write } from './author.js';
import { callerOf, codeOf, listen, liveApps, runningApp } from './engine.js';
import { callApp, type AppCaller } from './methods.js';
import { fieldValues } from './records.js';
import { shippedFiles } from './shipped.js';
import { getApp, listVersions, readLogs, saveSecret, versionFiles } from './store.js';
import { pageSeen } from './seen.js';
import { filesBefore, listTurns, readImage } from './turns.js';

export const routes = createRouter();

const log = (text: string) => console.log(`[decroche] ${text}`);
const Call = z.object({ method: z.string().max(80), input: z.unknown().optional() });
const Files = z.record(z.string().max(120), z.string().max(LIMITS.fileBytes));
const Revision = z.number().int().positive();

/** A streamed answer; `stop`: on close */
function stream(res: Response) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
  });
  // As long as nothing is written, a proxy could cut the connection
  const alive = setInterval(() => res.write(': ok\n\n'), 15_000);
  res.on('close', () => clearInterval(alive));
  return {
    send: (event: unknown) => {
      if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
    },
    end: () => {
      clearInterval(alive);
      res.end();
    },
  };
}

/* ---- A module's files (`core.files`): their content goes through the surrounding page, not through its code ------ */

const FileQuery = z.object({
  name: z.string().min(1).max(1000),
  clientId: z.coerce.number().int().positive().optional(),
});
const Whole = z.coerce.number().int().nonnegative();
const AttachmentPlace = z.object({
  boxId: Whole,
  folder: z.enum(['inbox', 'sent']),
  uid: Whole,
  index: Whole,
});
const fileBody = raw({ type: 'application/octet-stream', limit: FILE_BYTES });
/** `callerFor`: the live module, or the editor's draft, with the same files */
function fileRoutes(
  router: ReturnType<typeof createRouter>,
  path: string,
  callerFor: (req: Request) => AppCaller | Promise<AppCaller>,
): void {
  router.post(`${path}/files`, async (req, res) => {
    const { name, clientId = null } = parseBody(FileQuery, req.query);
    const caller = await callerFor(req);
    assertMayAdd(caller, clientId);
    await new Promise<void>((resolve, reject) =>
      fileBody(req, res, (error?: unknown) => (error ? reject(error as Error) : resolve())),
    );
    const content = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    res.json({ value: await addFile(caller, { name, clientId, content }) });
  });
  /** Always saved, never opened by the browser: a file can contain anything */
  const save = (res: Response, { name, content }: { name: string; content: Buffer }) =>
    res
      .attachment(name)
      .type('application/octet-stream')
      .set({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
      .send(content);
  router.get(`${path}/files/:file`, async (req, res) => {
    save(res, await readFile(await callerFor(req), parseId(req.params.file)));
  });
  /** An email attachment (`mail.get`): its mailbox, folder, message and position */
  router.get(`${path}/mail/:boxId/:folder/:uid/:index`, async (req, res) => {
    const { index, ...place } = parseBody(AttachmentPlace, req.params);
    save(res, await readAttachment(await callerFor(req), place, index));
  });
}

/* ---- A live module ------------------------------------------------------------------------------------------------ */

const live = (id: string) => {
  const app = runningApp(id);
  if (!app) throw new NotFoundError('This module is off.');
  return app;
};
routes.get('/live/:id', (req, res) => {
  const { version, built } = live(String(req.params.id));
  // A module published before its code carried them only has its permissions in its manifest
  res.json({ version, code: { ...built.code, permissions: built.manifest.permissions } });
});
routes.post('/live/:id/call', async (req, res) => {
  const { method, input } = parseBody(Call, req.body);
  const caller = callerOf(codeOf(live(String(req.params.id))));
  res.json({ value: (await callApp(method, input, caller)) ?? null });
});
fileRoutes(routes, '/live/:id', (req) => callerOf(codeOf(live(String(req.params.id)))));
/** Values of the filters they add to the client list */
routes.get('/fields', (_req, res) => {
  res.json(
    Object.fromEntries(
      liveApps().flatMap(({ id, clientFields }) =>
        clientFields
          .filter(({ filter }) => filter)
          .map((field) => [`${id}.${field.key}`, fieldValues(id, field)]),
      ),
    ),
  );
});
/** What is happening, for open module pages */
routes.get('/events', (_req, res) => {
  // First: without an account, the response is still an ordinary error
  let send: (event: unknown) => void = () => undefined;
  const stop = listen((event) => send(event));
  send = stream(res).send;
  res.on('close', stop);
});

/* ---- The editor ---------------------------------------------------------------------------------------------------- */

const drafts = createRouter();
routes.use('/apps', requireAdmin, drafts);

drafts.get('/', (_req, res) => {
  res.json(summaries());
});
drafts.post('/', async (req, res) => {
  const { name, files } = parseBody(
    z.object({ name: z.string().trim().min(1).max(60), files: Files }),
    req.body,
  );
  res.json(await createApp(name, files));
});
/** A received module: no permission is accepted in advance, and nothing is live */
drafts.post('/import', async (req, res) => {
  const { name, files } = parseBody(
    z.object({
      format: z.literal('decroche-module', 'This file is not a Décroche module.'),
      version: z.literal(1, 'This module comes from a newer version of Décroche.'),
      name: z.string().trim().min(1).max(60),
      files: Files,
    }),
    req.body,
  );
  res.json(await createApp(name, files));
});

drafts.get('/:id', async (req, res) => {
  res.json({ draft: await readDraft(req.params.id), turns: listTurns(req.params.id) });
});
drafts.delete('/:id', async (req, res) => {
  assertFree(req.params.id);
  await deleteApp(req.params.id);
  res.json(summaries());
});
drafts.get('/:id/export', async (req, res) => {
  const app = getApp(req.params.id);
  const { manifest } = await compiledDraft(app);
  const file: AppExport = {
    format: 'decroche-module',
    version: 1,
    name: manifest?.name ?? app.id,
    files: app.files,
  };
  res.setHeader('content-disposition', `attachment; filename="${app.id}.decroche.json"`).json(file);
});

/** Modules the AI is writing: nobody else touches them in the meantime */
const writing = new Set<string>();
function assertFree(id: string): void {
  if (writing.has(id))
    throw new BadRequestError('The AI is writing this module. Wait for it to finish, or stop it.');
}
async function replaceFiles(id: string, files: AppFiles, revision: number) {
  assertFree(id);
  writeDraft(id, files, revision);
  return readDraft(id);
}

drafts.put('/:id/files', async (req, res) => {
  const { files, revision } = parseBody(z.object({ files: Files, revision: Revision }), req.body);
  res.json(await replaceFiles(req.params.id, files, revision));
});
drafts.post('/:id/call', async (req, res) => {
  const { method, input } = parseBody(Call, req.body);
  const caller = callerOf(await draftCode(req.params.id));
  res.json({ value: (await callApp(method, input, caller)) ?? null });
});
fileRoutes(drafts, '/:id', async (req) => callerOf(await draftCode(String(req.params.id))));
drafts.post('/:id/grant', async (req, res) => {
  acceptGrant(req.params.id);
  res.json(await readDraft(req.params.id));
});
drafts.put('/:id/secrets/:name', async (req, res) => {
  const { value } = parseBody(z.object({ value: z.string().trim().max(4000) }), req.body);
  const { manifest } = await compiledDraft(getApp(req.params.id));
  if (!manifest?.secrets.some(({ name }) => name === req.params.name))
    throw new NotFoundError('Secret not found');
  saveSecret(req.params.id, req.params.name, value);
  res.json(await readDraft(req.params.id));
});

drafts.post('/:id/publish', async (req, res) => {
  const body = parseBody(
    z.object({
      revision: Revision,
      note: z.string().trim().max(200).default(''),
      accept: z.boolean(),
    }),
    req.body,
  );
  assertFree(req.params.id);
  res.json(await publishApp(req.params.id, body));
});
drafts.put('/:id/enabled', (req, res) => {
  const { enabled } = parseBody(z.object({ enabled: z.boolean() }), req.body);
  setModuleEnabled(req.params.id, enabled, log);
  res.json(summaries());
});
drafts.get('/:id/versions', (req, res) => {
  res.json(listVersions(getApp(req.params.id).id));
});
/** An old version comes back into the draft: we look at it before publishing it again */
drafts.post('/:id/versions/:version/restore', async (req, res) => {
  const { version, revision } = parseBody(
    z.object({ version: z.coerce.number().int().positive(), revision: Revision }),
    { ...(req.body as object), version: req.params.version },
  );
  res.json(await replaceFiles(req.params.id, versionFiles(req.params.id, version), revision));
});
/** Décroche's version comes back into the draft, also to be looked at before publishing it */
drafts.post('/:id/original', async (req, res) => {
  const { revision } = parseBody(z.object({ revision: Revision }), req.body);
  const files = shippedFiles(req.params.id);
  if (!files) throw new NotFoundError('This module doesn’t come with Décroche.');
  res.json(await replaceFiles(req.params.id, files, revision));
});
drafts.get('/:id/logs', (req, res) => {
  res.json(readLogs(getApp(req.params.id).id));
});

/* ---- Ask the AI -------------------------------------------------------------------------------------------------------- */

drafts.post('/:id/turns/:turn/undo', async (req, res) => {
  const { turn, revision } = parseBody(
    z.object({ turn: z.coerce.number().int().positive(), revision: Revision }),
    { ...(req.body as object), turn: req.params.turn },
  );
  res.json(await replaceFiles(req.params.id, filesBefore(req.params.id, turn), revision));
});
/** What the page looked like once drawn, for the AI that waits to know */
drafts.post('/:id/seen', (req, res) => {
  const { check, problem, page } = parseBody(
    z.object({
      check: z.uuid(),
      problem: z.string().max(3000).nullable(),
      page: z.string().max(200).nullable(),
    }),
    req.body,
  );
  pageSeen(req.params.id, check, { problem, page });
  res.json({});
});
drafts.get('/:id/images/:image', (req, res) => {
  sendImage(res, readImage(req.params.id, parseId(req.params.image)));
});
drafts.post('/:id/ask', async (req, res) => {
  const id = getApp(req.params.id).id;
  const { request, images, repair, language } = parseBody(
    z
      .object({
        request: z.string().trim().max(LIMITS.request),
        images: AiImages,
        repair: z.boolean().default(false),
        language: z.enum(['fr', 'en']),
      })
      .refine(({ request, images }) => request || images.length, 'Write what you want.'),
    req.body,
  );
  if (!claudeConfigured())
    throw new BadRequestError('First add your Claude key in Settings → Models and budget.');
  assertBudgetAvailable();
  // The one just stopped takes a moment to finish
  for (let wait = 0; writing.has(id) && wait < 20; wait += 1) await setTimeout(100);
  assertFree(id);
  writing.add(id);
  const stop = new AbortController();
  // Tab closed or “Stop”: we don't pay for the rest
  res.on('close', () => stop.abort());
  const { send, end } = stream(res);
  try {
    await write({
      id,
      request,
      images,
      repair,
      language,
      signal: stop.signal,
      send: send as (event: BuildEvent) => void,
    });
  } catch (error) {
    // The answer has started: no HTTP status left to give. The UI reloads the module.
    console.error('[builder]', error);
  } finally {
    writing.delete(id);
    end();
  }
});
