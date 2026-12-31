/**
 * Module Trouver : recherches de nouveaux clients par l'IA et dans les sources ouvertes, tri des lieux
 * trouvés, consignes apprises. Ses premières tables viennent des migrations du noyau, d'avant qu'il soit un module.
 */
import { defineServerModule, watchActivity } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { BUSINESS_TYPES_TABLE, businessTypes } from './business-types/store.js';
import { engine } from './engine.js';
import { env } from './env.js';
import { activeRules } from './db/learning.js';
import { addSearchCost, leadOrigin, leadScore, markInterruptedSearches } from './db/searches.js';
import { LEARNING_SYSTEM } from './learning/logic.js';
import { routes } from './routes/index.js';
import { assertItemsAccess } from './search/access.js';
import { discoveryQueue } from './search/index.js';
import { DISCOVERY_SYSTEM, PLANNER_SYSTEM, VERIFY_SYSTEM } from './search/prompts.js';
import { OWN_SOURCES_TABLE, ownNames } from './sources/own/store.js';
import { allSources } from './sources/registry.js';

export default defineServerModule({
  manifest,
  migrations: [OWN_SOURCES_TABLE, BUSINESS_TYPES_TABLE],
  routes,
  businessTypes,
  lead: { detail: leadOrigin, score: leadScore },
  search: { engine },
  services: { 'find.assert_items': assertItemsAccess },
  start: () =>
    watchActivity('recherche de clients', () => discoveryQueue.running + discoveryQueue.queued > 0),
  resume: markInterruptedSearches,
  status: () => ({
    foursquare: Boolean(env.fsqHfToken),
    google: Boolean(env.googlePlacesApiKey),
    // Leurs noms, pour dire à chacun d'où vient un client
    sources: {
      ...ownNames(),
      ...Object.fromEntries(
        allSources().flatMap(({ id, name, type }) => (type === 'service' ? [[id, name]] : [])),
      ),
    },
  }),
  ai: {
    spent: addSearchCost,
    learnedRules: {
      list: () => activeRules().map((rule) => rule.text),
      page: '/settings/learnings',
    },
    steps: [
      {
        id: 'search_plan',
        language: 'en',
        base: PLANNER_SYSTEM,
        learnedRules: true,
        moment: 'search',
        label: 'Comprendre ta demande',
        text: 'Elle en tire une zone, des critères et les recherches à faire.',
        example: 'Pense aussi aux communes voisines.',
      },
      {
        id: 'discovery',
        language: 'en',
        base: DISCOVERY_SYSTEM,
        learnedRules: true,
        moment: 'search',
        label: 'Chercher sur le web',
        text: 'Elle repère des lieux qui pourraient convenir, sans encore les vérifier.',
        example: 'Laisse de côté les chaînes d’hôtels.',
      },
      {
        id: 'verification',
        language: 'en',
        base: VERIFY_SYSTEM,
        learnedRules: true,
        moment: 'search',
        label: 'Vérifier un lieu trouvé',
        text: 'Elle lit son site, contrôle tes critères et lui donne une note.',
        example: 'Sans numéro de téléphone, jamais plus de 50 sur 100.',
      },
      {
        id: 'learning_rules',
        language: 'en',
        base: LEARNING_SYSTEM,
        moment: 'review',
        label: 'Apprendre de tes choix',
        text: 'Elle transforme tes raisons d’écarter un lieu en consignes pour la suite.',
        example: 'Des consignes courtes, une seule idée chacune.',
      },
    ],
    tables: [
      {
        name: 'searches',
        about:
          'searches(id, title, prompt, status, target_count, cost_usd, created_at) : recherches de nouveaux clients faites dans « Trouver ».',
        sql: 'SELECT id, title, prompt, status, target_count, cost_usd, created_at FROM app.discovery_searches WHERE $ME(user_id)',
      },
      {
        name: 'search_results',
        about:
          'search_results(id, search_id, name, website, city, country, phone, email, fit_score, fit_reason, status, status_reason, client_id) : lieux trouvés. status : pending (à trier), accepted (devenu client), rejected, duplicate, blocked.',
        sql: `SELECT i.id, i.search_id, i.name, i.website, i.city, i.country, i.phone, i.email, i.fit_score, i.fit_reason, i.status, i.status_reason, CASE WHEN $MINE(i.lead_id) THEN i.lead_id END AS client_id
      FROM app.discovery_items i JOIN app.discovery_searches s ON s.id = i.search_id WHERE $ME(s.user_id)`,
      },
    ],
  },
});
