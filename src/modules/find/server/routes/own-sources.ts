/**
 * Sources et types de clients écrits dans l'interface, pour un administrateur seulement :
 *
 * - GET    /sources/own/:id     → OwnSource, sans sa clé
 * - POST   /sources/own         OwnSourceInput → OwnSource
 * - PUT    /sources/own/:id     OwnSourceInput → OwnSource (clé absente : on garde l'ancienne si le site est le même)
 * - DELETE /sources/own/:id     ses clients restent, ses réponses gardées partent
 * - POST   /sources/own/test    OwnSourceTestInput → OwnSourceTest : un appel, rien n'est enregistré
 * - POST   /sources/types, PUT et DELETE /sources/types/:id  BusinessTypeInput → SourcesSettingsResponse
 */
import {
  BadRequestError,
  createRouter,
  parseBody,
  requireAdmin,
  z,
} from '../../../../sdk/server.js';

import {
  KEY_PLACES,
  MAX_PAGE_SIZE,
  MAX_PAGES,
  OWN_FIELDS,
  type OwnSourceTest,
} from '../../shared/own-sources.js';
import { deleteBusinessType, saveBusinessType } from '../business-types/store.js';
import { AreaError, resolveArea } from '../sources/area.js';
import { GoogleType, KindTerms } from '../sources/config.js';
import { sourcesSettingsResponse } from '../sources/index.js';
import { testOwn } from '../sources/own/fetch.js';
import { checkRequest } from '../sources/own/request.js';
import { deleteOwn, getOwn, keyFor, saveOwn } from '../sources/own/store.js';

export const ownSourcesRouter = createRouter();
ownSourcesRouter.use(['/own', '/types'], requireAdmin);

const Path = z.array(z.string().max(200)).max(8);
const Request = z.object({
  url: z.string().trim().min(1, 'Écris son adresse').max(2000),
  method: z.enum(['GET', 'POST']),
  body: z.string().max(10_000),
  auth: z.object({ place: z.enum(KEY_PLACES), name: z.string().trim().max(60) }),
  firstPage: z.union([z.literal(0), z.literal(1)]),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE),
});
const Key = z.string().max(2000).nullish();
const Input = z.object({
  name: z.string().trim().min(1, 'Donne-lui un nom').max(60),
  config: Request.extend({
    listPath: Path,
    mapping: z.partialRecord(z.enum(OWN_FIELDS), Path.min(1)),
    maxPages: z.number().int().min(1).max(MAX_PAGES),
  }),
  key: Key,
});

ownSourcesRouter.post('/own/test', async (req, res) => {
  const { config, key, id, query, city } = parseBody(
    z.object({
      config: Request,
      key: Key,
      id: z.string().max(60).optional(),
      query: z.string().trim().min(1, 'Écris un mot à chercher').max(100),
      city: z.string().trim().min(1, 'Écris une ville').max(120),
    }),
    req.body,
  );
  checkRequest(config);
  const usable = keyFor(config, key, id);
  const area = await resolveArea(city, []).catch((error: unknown) => {
    throw error instanceof AreaError ? new BadRequestError(error.message) : error;
  });
  const answer: OwnSourceTest = await testOwn(config, usable, area, query);
  res.json(answer);
});
ownSourcesRouter.get('/own/:id', (req, res) => {
  res.json(getOwn(req.params.id));
});
ownSourcesRouter.post('/own', (req, res) => {
  res.status(201).json(saveOwn(parseBody(Input, req.body)));
});
ownSourcesRouter.put('/own/:id', (req, res) => {
  res.json(saveOwn(parseBody(Input, req.body), req.params.id));
});
ownSourcesRouter.delete('/own/:id', (req, res) => {
  deleteOwn(req.params.id);
  res.json({ ok: true });
});

const TypeInput = z.object({
  label: z.string().trim().min(1, 'Donne-lui un nom').max(40),
  plural: z.string().trim().min(1, 'Écris son pluriel').max(40),
  words: KindTerms.words.min(1, 'Écris au moins un mot'),
  osm: KindTerms.osm,
  naf: KindTerms.naf,
  overture: KindTerms.overture,
  google: GoogleType.nullable(),
});
ownSourcesRouter.post('/types', async (req, res) => {
  saveBusinessType(parseBody(TypeInput, req.body));
  res.status(201).json(await sourcesSettingsResponse());
});
ownSourcesRouter.put('/types/:id', async (req, res) => {
  saveBusinessType(parseBody(TypeInput, req.body), req.params.id);
  res.json(await sourcesSettingsResponse());
});
ownSourcesRouter.delete('/types/:id', async (req, res) => {
  deleteBusinessType(req.params.id);
  res.json(await sourcesSettingsResponse());
});
