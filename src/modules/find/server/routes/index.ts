/** Sous /api/modules/find. Un commercial y a ses recherches ; les réglages et les consignes sont à l'administrateur. */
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
