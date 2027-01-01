/**
 * Free data sources, described in the README (“Data sources”):
 *
 * - GET  /sources/overview            → SourcesOverviewResponse (“Sources” page: status, contributions, limits)
 * - GET  /sources/settings            → SourcesSettingsResponse (settings, default values, availability, Google quota)
 * - PUT  /sources/settings            { config: SourcesConfig | null } (null: default values)
 * - GET  /sources/searches/:id        → SearchSourcesResponse (chosen sources, statistics, availability)
 * - PUT  /sources/searches/:id        { sources, areaQuery }: refused while the search is running
 * - POST /sources/searches/:id/area   geocodes the area (Nominatim) → SearchSourceStats
 * - POST /sources/searches/:id/open-data  queries the ticked open sources and fills the pool, without verifying
 *                                      (free) → { summary: OpenDataSummary, sources: SearchSourcesResponse }
 * - GET  /sources/places?q=…          area suggestions while typing (Photon) → { items }
 */
import { z } from 'zod';

import {
  StateError,
  createRouter,
  idParam,
  parseBody,
  requireAdmin,
} from '../../../../sdk/server.js';

import { getSearchRow, searchPlan } from '../db/searches.js';
import { suggestPlaces } from '../sources/area.js';
import { EnabledSources, migrateLegacyConfig, SourcesConfigSchema } from '../sources/config.js';
import { findSource } from '../sources/registry.js';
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
    // Suggestions are a convenience: if they fail, free typing and “Check the area” still work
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
  sources: EnabledSources,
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
  if (!Object.entries(selection.sources).some(([id, on]) => on && findSource(id)))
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
