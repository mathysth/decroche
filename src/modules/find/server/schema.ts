/** Searches, what they found, what was learned from them, and what the sources answered. */
import {
  unique,
  sqliteTable,
  index,
  foreignKey,
  primaryKey,
  integer,
  text,
  real,
} from 'drizzle-orm/sqlite-core';

import type { AiProvider, Journey } from '../../../sdk/shared.js';
import type {
  DiscoveryItem,
  DiscoveryItemStatus,
  DiscoveryPlan,
  DiscoverySearchStatus,
  DiscoveryVerifyState,
  RejectReasonCode,
} from '../shared/types.js';
import { leads, users } from '../../../sdk/database.js';
import type { PoolState } from './sources/search-store.js';

export const discoverySearches = sqliteTable(
  'discovery_searches',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    prompt: text().notNull(),
    entity_type: text().$type<DiscoveryPlan['entityType']>().notNull(),
    geography: text(),
    criteria_json: text().notNull(),
    enrichments_json: text().notNull(),
    queries_json: text().notNull(),
    target_count: integer().notNull(),
    model: text().notNull(),
    verify_model: text().notNull(),
    status: text().$type<DiscoverySearchStatus>().default('draft').notNull(),
    progress: text(),
    error: text(),
    stop_requested: integer().default(0).notNull(),
    rounds: integer().default(0).notNull(),
    cost_eur: real().default(0).notNull(),
    web_searches: integer().default(0).notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    queries_run_json: text().default('[]').notNull(),
    /** Spend in dollars */
    cost_usd: real().default(0).notNull(),
    /** The search's own cap, in dollars; null = default cap */
    max_usd: real(),
    sources_json: text(),
    source_stats_json: text(),
    /** Provider for discovery and verification */
    provider: text().$type<AiProvider>().default('claude').notNull(),
    verify_provider: text().$type<AiProvider>().default('claude').notNull(),
    /** Original search when this one replays it with the other provider */
    replay_of: integer(),
    /** Learned instructions frozen on the search (JSON [{ id, text }]) and their fingerprint */
    rules_json: text(),
    rules_hash: text(),
    /** Journey given to kept leads */
    journey: text().$type<Journey>().default('call_first').notNull(),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    title: text(),
    /** The trade in the words of the free databases; null for a search from before */
    terms_json: text(),
  },
  (table) => [
    index('discovery_searches_user').on(table.user_id),
    index('discovery_searches_replay_of').on(table.replay_of),

    foreignKey({
      columns: [table.replay_of],
      foreignColumns: [table.id],
      name: 'fk_discovery_searches_replay_of_discovery_searches_id_fk',
    })
      .onUpdate('no action')
      .onDelete('set null'),
  ],
);

export const discoveryItems = sqliteTable(
  'discovery_items',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    search_id: integer()
      .notNull()
      .references(() => discoverySearches.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    website: text(),
    domain: text(),
    city: text(),
    country: text(),
    phone: text(),
    email: text(),
    instagram: text(),
    google_maps_url: text(),
    entity_type: text().$type<DiscoveryItem['entityType']>(),
    discovery_note: text(),
    criteria_json: text(),
    enrichments_json: text(),
    contact_sources_json: text(),
    fit_score: integer(),
    fit_reason: text(),
    sources_json: text().default('[]').notNull(),
    verify_state: text().$type<DiscoveryVerifyState>().default('queued').notNull(),
    verify_error: text(),
    status: text().$type<DiscoveryItemStatus>().default('pending').notNull(),
    status_reason: text(),
    lead_id: integer().references(() => leads.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    mandatory_json: text(),
    checks_json: text(),
    found_via_json: text(),
    pages_read_json: text(),
    siret: text(),
    origins_json: text(),
    field_sources_json: text(),
    address: text(),
    latitude: real(),
    longitude: real(),
    /** Reason for rejection */
    reject_code: text().$type<RejectReasonCode>(),
    reject_note: text(),
    /** What we plan to sell them, JSON */
    sales_plan: text(),
    /** Other sites, JSON array of addresses */
    other_websites: text(),
  },
  (table) => [
    index('discovery_items_lead').on(table.lead_id),
    index('discovery_items_domain').on(table.domain),
    index('discovery_items_search').on(table.search_id),
  ],
);

export const discoveryPool = sqliteTable(
  'discovery_pool',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    search_id: integer()
      .notNull()
      .references(() => discoverySearches.id, { onDelete: 'cascade' }),
    data_json: text().notNull(),
    keys_json: text().notNull(),
    score: real().default(0).notNull(),
    state: text().$type<PoolState>().notNull(),
    reason: text(),
    item_id: integer().references(() => discoveryItems.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [index('discovery_pool_search').on(table.search_id, table.state)],
);

export const rejectFeedback = sqliteTable(
  'reject_feedback',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    item_id: integer().references(() => discoveryItems.id, { onDelete: 'set null' }),
    search_id: integer().references(() => discoverySearches.id, { onDelete: 'set null' }),
    search_prompt: text().notNull(),
    reason: text().$type<RejectReasonCode>(),
    note: text(),
    candidate_json: text().notNull(),
    withdrawn_at: text(),
    processed_at: text(),
    created_at: text().notNull(),
  },
  (table) => [
    index('reject_feedback_search').on(table.search_id),
    index('reject_feedback_item').on(table.item_id),
    index('reject_feedback_created').on(table.created_at),
  ],
);

export const learnedRules = sqliteTable('learned_rules', {
  id: integer().primaryKey({ autoIncrement: true }),
  text: text().notNull(),
  enabled: integer().default(1).notNull(),
  origin: text().$type<'ai' | 'manual'>().default('ai').notNull(),
  feedback_ids_json: text().default('[]').notNull(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const sourceRecords = sqliteTable(
  'source_records',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    source: text().notNull(),
    external_id: text().notNull(),
    name: text(),
    latitude: real(),
    longitude: real(),
    country: text(),
    data_json: text().notNull(),
    raw_json: text(),
    license: text(),
    fetched_at: text().notNull(),
  },
  (table) => [
    unique('source_records_source_external_unique').on(table.source, table.external_id),
    index('source_records_geo').on(table.latitude, table.longitude),
  ],
);

export const sourceQueries = sqliteTable('source_queries', {
  key: text().primaryKey(),
  source: text().notNull(),
  params_json: text().notNull(),
  record_keys_json: text().notNull(),
  detail: text(),
  fetched_at: text().notNull(),
  expires_at: text().notNull(),
});

export const geocodeCache = sqliteTable('geocode_cache', {
  query: text().primaryKey(),
  result_json: text(),
  fetched_at: text().notNull(),
});

export const apiQuota = sqliteTable(
  'api_quota',
  {
    source: text().notNull(),
    month: text().notNull(),
    used: integer().default(0).notNull(),
  },
  (table) => [primaryKey({ columns: [table.source, table.month], name: 'api_quota_pk' })],
);

export const findOwnSources = sqliteTable('find_own_sources', {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  config_json: text().notNull(),
  key_enc: text(),
  key_hint: text().default('').notNull(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
  deleted_at: text(),
});

export const findBusinessTypes = sqliteTable('find_business_types', {
  id: text().primaryKey(),
  label: text().notNull(),
  plural: text().notNull(),
  terms_json: text().notNull(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
  deleted_at: text(),
});
