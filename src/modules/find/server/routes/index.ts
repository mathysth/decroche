/**
 * Under /api/modules/find. A salesperson has their searches there; settings and instructions belong to the
 * administrator.
 */
import { createRouter, requireAdmin } from '../../../../sdk/server.js';
import { learningRouter } from './learning.js';
import { ownSourcesRouter } from './own-sources.js';
import { searchesRouter } from './searches.js';
import { sourcesRouter } from './sources.js';

export const routes = createRouter();
routes.use('/sources', ownSourcesRouter);
routes.use('/sources', sourcesRouter);
routes.use('/learning', requireAdmin, learningRouter);
routes.use(searchesRouter);
