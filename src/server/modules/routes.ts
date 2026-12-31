/** Adresses des modules : la page des réglages, les blocs d'un client, et les adresses propres à chacun */
import { Router } from 'express';
import { z } from 'zod';

import { MODULE_PERMISSIONS, type EnabledModules } from '../../shared/modules.js';
import { getLeadRow } from '../db/leads.js';
import { leadDetail } from '../routes/leads.js';
import { idParam, parseBody } from '../routes/http.js';
import { leadParamGuard, requireAdmin } from '../services/accounts/access.js';
import {
  hasBlockProviders,
  leadBlocks,
  listModules,
  runBlockAction,
  setModuleEnabled,
} from './manage.js';
import { registeredModules } from './registered.js';
import { activeModules, activeTrade, moduleStatuses, requireModule } from './registry.js';
import {
  acceptPermissions,
  addRemote,
  previewRemote,
  refreshRemote,
  removeRemote,
  renewSecret,
} from './remote.js';
import { moduleSettings, saveModuleSettings } from './settings.js';

const log = (message: string) => console.log(`[decroche] ${message}`);
const Url = z.string().trim().min(1).max(500);
const Permissions = z.array(z.enum(MODULE_PERMISSIONS)).max(MODULE_PERMISSIONS.length);

/** Après loadModules() : les adresses de chaque module sont posées une fois, et répondent 404 quand il est éteint */
export function modulesRouter(): Router {
  const router = Router();

  router.get('/enabled', (_req, res) => {
    const answer: EnabledModules = {
      enabled: activeModules().map(({ manifest }) => manifest.id),
      status: moduleStatuses(),
      settings: Object.fromEntries(
        activeModules()
          .filter(({ manifest }) => manifest.settings?.length)
          .map(({ manifest }) => [manifest.id, moduleSettings(manifest.id)]),
      ),
      categories: Object.fromEntries(
        activeModules().flatMap(({ manifest: { id, category } }) =>
          category ? [[id, category]] : [],
        ),
      ),
      blocks: hasBlockProviders(),
      trade: activeTrade(),
    };
    res.json(answer);
  });

  const admin = Router();
  admin.use(requireAdmin);
  admin.get('/', (_req, res) => {
    res.json(listModules());
  });
  admin.post('/preview', async (req, res) => {
    const { url } = parseBody(z.object({ url: Url }), req.body);
    res.json(await previewRemote(url));
  });
  admin.post('/', async (req, res) => {
    const { url, permissions } = parseBody(
      z.object({ url: Url, permissions: Permissions }),
      req.body,
    );
    const { id, secret } = await addRemote(url, permissions);
    res.json({ id, secret, modules: listModules() });
  });
  admin.put('/:id/enabled', (req, res) => {
    const { enabled } = parseBody(z.object({ enabled: z.boolean() }), req.body);
    setModuleEnabled(String(req.params.id), enabled, log);
    res.json(listModules());
  });
  admin.put('/:id/settings', (req, res) => {
    const values = parseBody(z.record(z.string(), z.unknown()), req.body);
    saveModuleSettings(String(req.params.id), values);
    res.json(listModules());
  });
  admin.post('/:id/refresh', async (req, res) => {
    await refreshRemote(String(req.params.id));
    res.json(listModules());
  });
  admin.put('/:id/permissions', (req, res) => {
    const { permissions } = parseBody(z.object({ permissions: Permissions }), req.body);
    acceptPermissions(String(req.params.id), permissions);
    res.json(listModules());
  });
  admin.post('/:id/secret', (req, res) => {
    res.json({ secret: renewSecret(String(req.params.id)) });
  });
  admin.delete('/:id', (req, res) => {
    removeRemote(String(req.params.id));
    res.json(listModules());
  });
  router.use('/admin', admin);

  for (const { manifest, routes } of registeredModules())
    if (routes) router.use(`/${manifest.id}`, requireModule(manifest.id), routes);
  return router;
}

/** Monté sur /api/leads, à côté des adresses du noyau */
export function moduleLeadsRouter(): Router {
  const router = Router();
  router.param('id', leadParamGuard);

  router.get('/:id/blocks', async (req, res) => {
    const id = idParam(req);
    getLeadRow(id);
    res.json(await leadBlocks(id));
  });
  router.post('/:id/blocks/:module/:action', async (req, res) => {
    const id = idParam(req);
    getLeadRow(id);
    await runBlockAction(String(req.params.module), id, String(req.params.action));
    res.json({ detail: leadDetail(id), ...(await leadBlocks(id)) });
  });

  for (const { manifest, leadRoutes } of registeredModules())
    if (leadRoutes)
      router.use(`/:id/modules/${manifest.id}`, requireModule(manifest.id), leadRoutes);
  return router;
}
