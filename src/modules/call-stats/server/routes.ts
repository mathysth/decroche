/** Statistiques : un commercial voit ses appels, l'admin ceux de tout le monde */

import { createRouter, z, parseBody, parseId, salesScope } from '../../../sdk/server.js';

import { STATS_PERIODS } from '../shared/stats.js';
import { callStats, personCalls } from './store.js';

export const routes = createRouter();

const PeriodQuery = z.object({ period: z.enum(STATS_PERIODS).default('7d') });

routes.get('/', (req, res) => {
  const { period } = parseBody(PeriodQuery, req.query ?? {});
  res.json(callStats(period, salesScope()));
});

/** Qui une personne a appelé ; `none` : les appels notés avant les comptes */
routes.get('/:person', (req, res) => {
  const { period } = parseBody(PeriodQuery, req.query ?? {});
  const { person } = req.params;
  res.json(personCalls(period, person === 'none' ? null : parseId(person), salesScope()));
});
