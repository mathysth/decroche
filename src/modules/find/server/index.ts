/**
 * Find module: searches for new clients by the AI and in open sources, sorting of found places, learned instructions.
 * Its first tables come from the core migrations, from before it was a module.
 */
import { isNull } from 'drizzle-orm';

import { db, defineServerModule, watchActivity } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { BUSINESS_TYPES_TABLE, businessTypes } from './business-types/store.js';
import { engine } from './engine.js';
import { env } from './env.js';
import { activeRules } from './db/learning.js';
import { addSearchCost, leadOrigin, leadScore, markInterruptedSearches } from './db/searches.js';
import { LEARNING_SYSTEM } from './learning/logic.js';
import { routes } from './routes/index.js';
import { discoverySearches } from './schema.js';
import { assertItemsAccess } from './search/access.js';
import { discoveryQueue } from './search/index.js';
import { DISCOVERY_SYSTEM, PLANNER_SYSTEM, VERIFY_SYSTEM } from './search/prompts.js';
import { OWN_SOURCES_TABLE, ownNames } from './sources/own/store.js';
import { allSources } from './sources/registry.js';

export default defineServerModule({
  manifest,
  migrations: [OWN_SOURCES_TABLE, BUSINESS_TYPES_TABLE],
  stepsBeforeDrizzle: 2,
  firstAccount: (userId) => {
    db()
      .update(discoverySearches)
      .set({ user_id: userId })
      .where(isNull(discoverySearches.user_id))
      .run();
  },
  routes,
  businessTypes,
  lead: { detail: leadOrigin, score: leadScore },
  search: { engine },
  services: { 'find.assert_items': assertItemsAccess },
  start: () =>
    watchActivity('client search', () => discoveryQueue.running + discoveryQueue.queued > 0),
  resume: markInterruptedSearches,
  status: () => ({
    foursquare: Boolean(env.fsqHfToken),
    google: Boolean(env.googlePlacesApiKey),
    // Their names, to tell everyone where a client comes from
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
        base: PLANNER_SYSTEM,
        learnedRules: true,
        moment: 'search',
        label: 'Understanding your request',
        text: 'It turns it into an area, criteria and the searches to run.',
        example: 'Think of the neighbouring towns too.',
      },
      {
        id: 'discovery',
        base: DISCOVERY_SYSTEM,
        learnedRules: true,
        moment: 'search',
        label: 'Searching the web',
        text: 'It spots places that could fit, without checking them yet.',
        example: 'Leave out hotel chains.',
      },
      {
        id: 'verification',
        base: VERIFY_SYSTEM,
        learnedRules: true,
        moment: 'search',
        label: 'Checking a place it found',
        text: 'It reads the website, checks your criteria and gives the place a score.',
        example: 'Without a phone number, never more than 50 out of 100.',
      },
      {
        id: 'learning_rules',
        base: LEARNING_SYSTEM,
        moment: 'review',
        label: 'Learning from your choices',
        text: 'It turns your reasons for rejecting a place into rules for next time.',
        example: 'Short rules, one idea each.',
      },
    ],
    tables: [
      {
        name: 'searches',
        about:
          'searches(id, title, prompt, status, target_count, cost_usd, created_at): searches for new clients run in “Find”.',
        sql: 'SELECT id, title, prompt, status, target_count, cost_usd, created_at FROM app.discovery_searches WHERE $ME(user_id)',
      },
      {
        name: 'search_results',
        about:
          'search_results(id, search_id, name, website, city, country, phone, email, fit_score, fit_reason, status, status_reason, client_id): places found. status: pending (to sort), accepted (now a client), rejected, duplicate, blocked.',
        sql: `SELECT i.id, i.search_id, i.name, i.website, i.city, i.country, i.phone, i.email, i.fit_score, i.fit_reason, i.status, i.status_reason, CASE WHEN $MINE(i.lead_id) THEN i.lead_id END AS client_id
      FROM app.discovery_items i JOIN app.discovery_searches s ON s.id = i.search_id WHERE $ME(s.user_id)`,
      },
    ],
  },
});
