/**
 * Adresses du créateur de modules. Tout le monde ouvre un module en ligne et appelle le core à travers lui, avec ses propres
 * droits ; écrire, essayer et mettre en ligne est réservé aux administrateurs.
 */
import { setTimeout } from 'node:timers/promises';
import type { Response } from 'express';

import {
  assertBudgetAvailable,
  BadRequestError,
  claudeConfigured,
  createRouter,
  NotFoundError,
  parseBody,
  requireAdmin,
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
import { callApp } from './methods.js';
import { fieldValues } from './records.js';
import { shippedFiles } from './shipped.js';
import { getApp, listVersions, readLogs, saveSecret, versionFiles } from './store.js';
import { filesBefore, listTurns } from './turns.js';

export const routes = createRouter();

const log = (text: string) => console.log(`[decroche] ${text}`);
const Call = z.object({ method: z.string().max(80), input: z.unknown().optional() });
const Files = z.record(z.string().max(120), z.string().max(LIMITS.fileBytes));
const Revision = z.number().int().positive();

/** Une réponse au fil de l'eau ; `stop` : à la fermeture */
function stream(res: Response) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
  });
  // Tant que rien ne s'écrit, un relais pourrait couper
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

/* ---- Un module en ligne ------------------------------------------------------------------------------------------- */

const live = (id: string) => {
  const app = runningApp(id);
  if (!app) throw new NotFoundError('Ce module est éteint.');
  return app;
};
routes.get('/live/:id', (req, res) => {
  const { version, built } = live(String(req.params.id));
  res.json({ version, code: built.code });
});
routes.post('/live/:id/call', async (req, res) => {
  const { method, input } = parseBody(Call, req.body);
  const caller = callerOf(codeOf(live(String(req.params.id))));
  res.json({ value: (await callApp(method, input, caller)) ?? null });
});
/** Valeurs des filtres qu'ils ajoutent à la liste des clients */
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
/** Ce qui se passe, pour les pages de modules ouvertes */
routes.get('/events', (_req, res) => {
  // D'abord : sans compte, la réponse est encore une erreur ordinaire
  let send: (event: unknown) => void = () => undefined;
  const stop = listen((event) => send(event));
  send = stream(res).send;
  res.on('close', stop);
});

/* ---- L'éditeur ----------------------------------------------------------------------------------------------------- */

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
/** Un module reçu : aucun droit n'est accepté d'avance, et rien n'est en ligne */
drafts.post('/import', async (req, res) => {
  const { name, files } = parseBody(
    z.object({
      format: z.literal('decroche-module', 'Ce fichier n’est pas un module de Décroche.'),
      version: z.literal(1, 'Ce module vient d’une version plus récente de Décroche.'),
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
drafts.delete('/:id', (req, res) => {
  assertFree(req.params.id);
  deleteApp(req.params.id);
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

/** Modules que l'IA est en train d'écrire : personne d'autre n'y touche pendant ce temps */
const writing = new Set<string>();
function assertFree(id: string): void {
  if (writing.has(id))
    throw new BadRequestError('L’IA écrit ce module. Attends la fin, ou arrête-la.');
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
drafts.post('/:id/grant', async (req, res) => {
  acceptGrant(req.params.id);
  res.json(await readDraft(req.params.id));
});
drafts.put('/:id/secrets/:name', async (req, res) => {
  const { value } = parseBody(z.object({ value: z.string().trim().max(4000) }), req.body);
  const { manifest } = await compiledDraft(getApp(req.params.id));
  if (!manifest?.secrets.some(({ name }) => name === req.params.name))
    throw new NotFoundError('Secret introuvable');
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
/** Une ancienne version revient dans le brouillon : on la regarde avant de la remettre en ligne */
drafts.post('/:id/versions/:version/restore', async (req, res) => {
  const { version, revision } = parseBody(
    z.object({ version: z.coerce.number().int().positive(), revision: Revision }),
    { ...(req.body as object), version: req.params.version },
  );
  res.json(await replaceFiles(req.params.id, versionFiles(req.params.id, version), revision));
});
/** La version de Décroche revient dans le brouillon, elle aussi à regarder avant de la mettre en ligne */
drafts.post('/:id/original', async (req, res) => {
  const { revision } = parseBody(z.object({ revision: Revision }), req.body);
  const files = shippedFiles(req.params.id);
  if (!files) throw new NotFoundError('Ce module n’est pas livré avec Décroche.');
  res.json(await replaceFiles(req.params.id, files, revision));
});
drafts.get('/:id/logs', (req, res) => {
  res.json(readLogs(getApp(req.params.id).id));
});

/* ---- Demander à l'IA --------------------------------------------------------------------------------------------------- */

drafts.post('/:id/turns/:turn/undo', async (req, res) => {
  const { turn, revision } = parseBody(
    z.object({ turn: z.coerce.number().int().positive(), revision: Revision }),
    { ...(req.body as object), turn: req.params.turn },
  );
  res.json(await replaceFiles(req.params.id, filesBefore(req.params.id, turn), revision));
});
drafts.post('/:id/ask', async (req, res) => {
  const id = getApp(req.params.id).id;
  const { request, repair, language } = parseBody(
    z.object({
      request: z.string().trim().min(1, 'Écris ce que tu veux.').max(LIMITS.request),
      repair: z.boolean().default(false),
      language: z.enum(['fr', 'en']),
    }),
    req.body,
  );
  if (!claudeConfigured())
    throw new BadRequestError('Ajoute d’abord ta clé de Claude dans Réglages → Modèles et budget.');
  assertBudgetAvailable();
  // Celle qu'on vient d'arrêter met un instant à finir
  for (let wait = 0; writing.has(id) && wait < 20; wait += 1) await setTimeout(100);
  assertFree(id);
  writing.add(id);
  const stop = new AbortController();
  // Onglet fermé ou « Arrêter » : on ne paie pas la suite
  res.on('close', () => stop.abort());
  const { send, end } = stream(res);
  try {
    await write({
      id,
      request,
      repair,
      language,
      signal: stop.signal,
      send: send as (event: BuildEvent) => void,
    });
  } catch (error) {
    // La réponse a commencé : plus de statut HTTP à donner. L'interface relit le module.
    console.error('[builder]', error);
  } finally {
    writing.delete(id);
    end();
  }
});
