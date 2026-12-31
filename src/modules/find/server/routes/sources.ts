/**
 * Sources de données gratuites, décrites dans le README (« Sources de données ») :
 *
 * - GET  /sources/overview            → SourcesOverviewResponse (page « Sources » : état, apports, limites)
 * - GET  /sources/settings            → SourcesSettingsResponse (réglages, valeurs par défaut, disponibilité, quota Google)
 * - PUT  /sources/settings            { config: SourcesConfig | null } (null : valeurs par défaut)
 * - GET  /sources/searches/:id        → SearchSourcesResponse (sources choisies, statistiques, disponibilité)
 * - PUT  /sources/searches/:id        { sources, areaQuery } : refusé pendant que la recherche tourne
 * - POST /sources/searches/:id/area   géocode la zone (Nominatim) → SearchSourceStats
 * - POST /sources/searches/:id/open-data  interroge les sources ouvertes cochées et remplit la réserve, sans vérifier
 *                                      (gratuit) → { summary: OpenDataSummary, sources: SearchSourcesResponse }
 * - GET  /sources/places?q=…          suggestions de zone pendant la saisie (Photon) → { items }
 */
import { z } from 'zod';

import {
  StateError,
  createRouter,
  idParam,
  parseBody,
  requireAdmin,
} from '../../../../sdk/server.js';

import { DISCOVERY_SOURCES } from '../../shared/types.js';
import { getSearchRow, searchPlan } from '../db/searches.js';
import { suggestPlaces } from '../sources/area.js';
import { migrateLegacyConfig, SourcesConfigSchema } from '../sources/config.js';
import { sourcesOverview } from '../sources/overview.js';
import {
  fillPoolNow,
  OpenDataBusyError,
  resolveSearchArea,
  saveSourcesConfig,
  searchSourcesResponse,
  setSearchSelection,
  sourcesSettingsResponse,
} from '../sources/index.js';
import { searchParamGuard } from '../search/access.js';

export const sourcesRouter = createRouter();
sourcesRouter.param('id', searchParamGuard);

sourcesRouter.get('/places', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
  try {
    res.json({ items: await suggestPlaces(q) });
  } catch {
    // Les suggestions sont un confort : en cas d'échec, la saisie libre et « Vérifier la zone » restent possibles
    res.json({ items: [] });
  }
});

sourcesRouter.get('/overview', requireAdmin, async (_req, res) => {
  res.json(await sourcesOverview());
});

sourcesRouter.get('/settings', async (_req, res) => {
  res.json(await sourcesSettingsResponse());
});

sourcesRouter.put('/settings', requireAdmin, async (req, res) => {
  const { config } = parseBody(z.object({ config: SourcesConfigSchema.nullable() }), req.body);
  saveSourcesConfig(config ? migrateLegacyConfig(config) : null);
  res.json(await sourcesSettingsResponse());
});

const SelectionSchema = z.object({
  sources: z.object(
    Object.fromEntries(DISCOVERY_SOURCES.map((source) => [source, z.boolean()])) as Record<
      (typeof DISCOVERY_SOURCES)[number],
      z.ZodBoolean
    >,
  ),
  areaQuery: z.string().max(200).nullable(),
});

sourcesRouter.get('/searches/:id', async (req, res) => {
  const id = idParam(req);
  getSearchRow(id);
  res.json(await searchSourcesResponse(id));
});

sourcesRouter.put('/searches/:id', async (req, res) => {
  const id = idParam(req);
  const row = getSearchRow(id);
  if (row.status === 'queued' || row.status === 'running')
    throw new StateError('Recherche en cours : arrête-la avant de changer ses sources.');
  const selection = parseBody(SelectionSchema, req.body);
  if (!Object.values(selection.sources).some(Boolean))
    throw new StateError('Garde au moins une source.');
  setSearchSelection(id, selection);
  res.json(await searchSourcesResponse(id));
});

sourcesRouter.post('/searches/:id/area', async (req, res) => {
  const id = idParam(req);
  res.json(await resolveSearchArea(id, searchPlan(getSearchRow(id))));
});

sourcesRouter.post('/searches/:id/open-data', async (req, res) => {
  const id = idParam(req);
  const row = getSearchRow(id);
  if (row.status === 'queued' || row.status === 'running')
    throw new StateError(
      'Recherche en cours : les sources ouvertes sont déjà interrogées par la recherche.',
    );
  try {
    const summary = await fillPoolNow(id, searchPlan(row));
    res.json({ summary, sources: await searchSourcesResponse(id) });
  } catch (error) {
    if (error instanceof OpenDataBusyError) throw new StateError(error.message);
    throw error;
  }
});
