/**
 * Module Concurrents : une fiche par concurrent dans Ventes, et « Déjà chez » sur chaque client et
 * chaque fiche trouvée. Ses tables viennent des migrations du noyau, d'avant qu'il soit un module.
 */
import { db, defineServerModule, watchActivity } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { leadRoutes, routes } from './routes.js';
import { isAnalyzing } from './running.js';
import {
  changeCompetitors,
  itemCompetitorIds,
  leadCompetitorPrices,
  leadCompetitors,
  listCompetitors,
} from './store.js';

const names = (leadId: number) => leadCompetitors(leadId).map(({ name }) => name);

export default defineServerModule({
  manifest,
  routes,
  leadRoutes,
  migrations: [
    // Le filtre « Déjà chez » des listes enregistrées était un champ du noyau
    `UPDATE lead_views
       SET filters_json = json_remove(
         json_set(filters_json, '$.modules',
           json_object('competitors:competitor', json(json_extract(filters_json, '$.competitors')))),
         '$.competitors')
       WHERE json_valid(filters_json) AND json_array_length(filters_json, '$.competitors') > 0`,
  ],
  lead: {
    detail: (leadId) => ({ prices: leadCompetitorPrices(leadId) }),
    facts: (leadId) => {
      const linked = leadCompetitors(leadId);
      return linked.length
        ? { ids: linked.map(({ id }) => id), names: linked.map(({ name }) => name) }
        : null;
    },
  },
  on: {
    // Noté pendant le tri : ça suit la fiche devenue client
    'find.accepted': ({ leadId, data }) => {
      if (leadId) changeCompetitors('lead', leadId, { add: itemCompetitorIds(data.itemId) });
    },
  },
  exportColumns: [{ header: 'concurrents', value: (leadId) => names(leadId).join(', ') }],
  start: () =>
    watchActivity('analyse d’un concurrent', () =>
      (db().prepare('SELECT id FROM competitors').all() as { id: number }[]).some(({ id }) =>
        isAnalyzing(id),
      ),
    ),
  ai: {
    filters: [
      {
        key: 'competitor',
        about: 'Concurrents chez qui le client est déjà',
        options: (scope) => listCompetitors(scope).map(({ id, name }) => ({ id, name })),
      },
    ],
    tables: [
      {
        name: 'competitors',
        about:
          'competitors(id, name, website, kind, pricing, features, strengths, weaknesses, reasons, pitch, notes) : concurrents. pitch : quoi dire face à eux.',
        sql: 'SELECT id, name, website, kind, pricing, features, strengths, weaknesses, reasons, pitch, notes FROM app.competitors',
      },
      {
        name: 'client_competitors',
        about:
          'client_competitors(client_id, competitor_id, competitor) : chez quel concurrent il est.',
        sql: `SELECT l.lead_id AS client_id, c.id AS competitor_id, c.name AS competitor FROM app.lead_competitors l JOIN app.competitors c ON c.id = l.competitor_id WHERE $MINE(l.lead_id)`,
      },
      {
        name: 'competitor_prices',
        about:
          'competitor_prices(competitor_id, client_id, amount, unit, plan, note, observed_at) : prix relevés chez les concurrents.',
        sql: `SELECT competitor_id, CASE WHEN $MINE(lead_id) THEN lead_id END AS client_id, amount, unit, plan, note, observed_at FROM app.competitor_prices WHERE lead_id IS NULL OR $MINE(lead_id)`,
      },
    ],
  },
});
