/** Clients and everything attached to them: calls, journal, texts, appointments, statuses, tags, views. */
import { isNull, sql } from 'drizzle-orm';
import {
  sqliteTable,
  sqliteView,
  index,
  primaryKey,
  unique,
  integer,
  text,
} from 'drizzle-orm/sqlite-core';

import type { EmailContext, Journey } from '../../../shared/outbox.js';
import type { StatusRole } from '../../../shared/statuses.js';
import type {
  CallOutcome,
  DncKind,
  EmailKind,
  EmailVariant,
  FollowUpOutcome,
  JobState,
  LeadEventKind,
  MeetingStatus,
  TextKind,
  TextLanguage,
} from '../../../shared/types.js';
import type { StatusKey } from '../statuses.js';
import { users } from './accounts.js';

export const leads = sqliteTable(
  'leads',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text(),
    website: text(),
    site_key: text(),
    email: text(),
    phone: text(),
    phone_key: text(),
    city: text(),
    notes: text(),
    source: text(),
    /** Status key (admin statuses); its behavior: roleOf(status) */
    status: text().$type<StatusKey>().notNull(),
    next_action_at: text(),
    job_state: text().$type<JobState>().default('idle').notNull(),
    job_step: text(),
    job_error: text(),
    record_json: text(),
    collection_json: text(),
    siret_check_json: text(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    follow_up_stopped_at: text(),
    follow_up_outcome: text().$type<FollowUpOutcome>(),
    journey: text().$type<Journey>().default('call_first').notNull(),
    /** Reply received by email not yet handled */
    reply_at: text(),
    reply_excerpt: text(),
    /** Account the lead is assigned to */
    assigned_user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    /** What we expect to sell them, JSON */
    sales_plan: text(),
    /** Other websites, JSON array of addresses */
    other_websites: text(),
    company_json: text(),
    /** Email to send, planned by hand */
    email_due_at: text(),
    /** Other emails added by hand, JSON array of addresses */
    other_emails: text(),
    /** Deleted and still recoverable; always null outside “Deleted clients” */
    deleted_at: text(),
    deleted_by: integer().references(() => users.id, { onDelete: 'set null' }),
    /** They received the link, interested or not */
    link_sent_at: text(),
    /** Who each number or address belongs to, JSON { key: name } */
    contact_names: text(),
    /** Its other statuses, JSON array of keys */
    also_statuses: text(),
    /** We wrote to them, waiting for their reply since */
    awaiting_since: text(),
    /** Converted by a payment: its previous statuses (JSON), the main one first */
    converted_from: text(),
  },
  (table) => [
    index('leads_deleted')
      .on(table.deleted_at)
      .where(sql`deleted_at IS NOT NULL`),
    index('leads_assigned_user').on(table.assigned_user_id),
    index('leads_status').on(table.status),
    index('leads_phone_key').on(table.phone_key),
    index('leads_email').on(table.email),
    index('leads_site_key').on(table.site_key),
  ],
);

/** Clients that are not in the trash: read this one, except to restore or erase */
export const liveLeads = sqliteView('live_leads').as((query) =>
  query.select().from(leads).where(isNull(leads.deleted_at)),
);

export const pages = sqliteTable(
  'pages',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    url: text().notNull(),
    title: text(),
    text: text().notNull(),
    fetched_at: text().notNull(),
  },
  (table) => [index('pages_lead').on(table.lead_id)],
);

export const callLogs = sqliteTable(
  'call_logs',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    at: text().notNull(),
    outcome: text().$type<CallOutcome>().notNull(),
    note: text(),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    include_in_ai: integer().default(1).notNull(),
    ai_summary: text(),
    ai_error: text(),
  },
  (table) => [index('call_logs_lead').on(table.lead_id)],
);

export const leadEvents = sqliteTable(
  'lead_events',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    at: text().notNull(),
    kind: text().$type<LeadEventKind>().notNull(),
    detail: text(),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    include_in_ai: integer().default(1).notNull(),
    ai_summary: text(),
    ai_error: text(),
    recipients: text(),
  },
  (table) => [index('lead_events_lead').on(table.lead_id, table.at)],
);

export const texts = sqliteTable(
  'texts',
  {
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    kind: text().$type<TextKind>().notNull(),
    subject: text(),
    body: text().notNull(),
    language: text().$type<TextLanguage>().notNull(),
    generated_at: text().notNull(),
    edited: integer().default(0).notNull(),
    sent_at: text(),
    variant: text().$type<EmailVariant>(),
    edited_by_user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    context: text().$type<EmailContext>(),
  },
  (table) => [primaryKey({ columns: [table.lead_id, table.kind], name: 'texts_pk' })],
);

export const textVariants = sqliteTable(
  'text_variants',
  {
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    kind: text().$type<EmailKind>().notNull(),
    variant: text().$type<EmailVariant>().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    language: text().$type<TextLanguage>().notNull(),
    generated_at: text().notNull(),
    context: text().$type<EmailContext>(),
  },
  (table) => [
    primaryKey({ columns: [table.lead_id, table.kind, table.variant], name: 'text_variants_pk' }),
  ],
);

export const meetings = sqliteTable(
  'meetings',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    at: text().notNull(),
    place: text(),
    contact_name: text(),
    note: text(),
    status: text().$type<MeetingStatus>().default('planned').notNull(),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [index('meetings_lead').on(table.lead_id, table.at)],
);

export const doNotContact = sqliteTable(
  'do_not_contact',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    kind: text().$type<DncKind>().notNull(),
    value: text().notNull(),
    reason: text(),
    created_at: text().notNull(),
  },
  (table) => [unique('do_not_contact_kind_value_unique').on(table.kind, table.value)],
);

export const leadStatuses = sqliteTable('lead_statuses', {
  key: text().primaryKey(),
  label: text().notNull(),
  color: text().notNull(),
  background: text().notNull(),
  role: text().$type<StatusRole>().notNull(),
  automatic: integer().default(0).notNull(),
  is_default: integer().default(0).notNull(),
  position: integer().notNull(),
  created_at: text().notNull(),
  updated_at: text().notNull(),
});

export const leadTags = sqliteTable(
  'lead_tags',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    label: text().notNull(),
    color: text().notNull(),
    background: text().notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [unique('lead_tags_label_unique').on(table.label)],
);

export const leadTagLinks = sqliteTable(
  'lead_tag_links',
  {
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    tag_id: integer()
      .notNull()
      .references(() => leadTags.id, { onDelete: 'cascade' }),
    created_at: text().notNull(),
  },
  (table) => [
    index('lead_tag_links_tag').on(table.tag_id),
    primaryKey({ columns: [table.lead_id, table.tag_id], name: 'lead_tag_links_pk' }),
  ],
);

export const leadViews = sqliteTable(
  'lead_views',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    user_id: integer()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    filters_json: text().notNull(),
    position: integer().notNull(),
    is_default: integer().default(0).notNull(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    ai_json: text(),
  },
  (table) => [index('lead_views_user').on(table.user_id, table.position)],
);

export const leadViewsSeeded = sqliteTable('lead_views_seeded', {
  user_id: integer()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
});

export const leadUndo = sqliteTable(
  'lead_undo',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    label: text().notNull(),
    snapshot_json: text().notNull(),
    created_at: text().notNull(),
    undone_at: text(),
  },
  (table) => [index('lead_undo_lead').on(table.lead_id, table.id)],
);
