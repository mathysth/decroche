/** Mailboxes, sequences, emails sent and received. */
import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  index,
  uniqueIndex,
  primaryKey,
  unique,
  integer,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

import type {
  MailboxProvider,
  OutgoingStatus,
  SequenceStatus,
  StopReason,
} from '../../../shared/outbox.js';
import type { EmailKind } from '../../../shared/types.js';
import { users } from './accounts.js';
import { leadEvents, leads } from './leads.js';

export const mailboxes = sqliteTable(
  'mailboxes',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    address: text().notNull(),
    display_name: text().notNull(),
    password_enc: text().notNull(),
    password_updated_at: text().notNull(),
    daily_cap: integer().notNull(),
    active: integer().default(1).notNull(),
    started_at: text().notNull(),
    imap_uid_validity: text(),
    imap_last_uid: integer().default(0).notNull(),
    last_check_at: text(),
    last_check_ok: integer(),
    last_check_message: text(),
    last_poll_at: text(),
    last_poll_ok: integer(),
    last_poll_message: text(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    provider: text().$type<MailboxProvider>().default('google').notNull(),
    /** Login address when `address` is an alias; null: the same one */
    login: text(),
    signature_html: text(),
    /** The only person who can read its messages; null: nobody */
    owner_user_id: integer().references((): AnySQLiteColumn => users.id, { onDelete: 'set null' }),
  },
  (table) => [unique('mailboxes_address_unique').on(table.address)],
);

export const emailSequences = sqliteTable(
  'email_sequences',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    mailbox_id: integer().references(() => mailboxes.id, { onDelete: 'set null' }),
    status: text().$type<SequenceStatus>().notNull(),
    dry_run: integer().default(1).notNull(),
    approved_at: text(),
    started_at: text(),
    finish_after: text(),
    finished_at: text(),
    stopped_at: text(),
    stop_reason: text().$type<StopReason>(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
    /** Account that approved the sending */
    approved_by_user_id: integer().references(() => users.id, { onDelete: 'set null' }),
    /** Know whether they open the emails of this sequence */
    track_opens: integer().default(1).notNull(),
  },
  (table) => [
    uniqueIndex('email_sequences_one_open')
      .on(table.lead_id)
      .where(sql`status IN ('pending_approval', 'active')`),
    index('email_sequences_status').on(table.status),
    index('email_sequences_lead').on(table.lead_id, table.id),
  ],
);

export const outgoingEmails = sqliteTable(
  'outgoing_emails',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    sequence_id: integer()
      .notNull()
      .references(() => emailSequences.id, { onDelete: 'cascade' }),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    step: text().$type<EmailKind>().notNull(),
    mailbox_id: integer().references(() => mailboxes.id, { onDelete: 'set null' }),
    status: text().$type<OutgoingStatus>().notNull(),
    to_address: text().notNull(),
    subject: text(),
    body: text(),
    scheduled_for: text(),
    sent_at: text(),
    dry_run: integer().default(1).notNull(),
    message_id: text(),
    attempts: integer().default(0).notNull(),
    error: text(),
    created_at: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [
    unique('outgoing_emails_sequence_step_unique').on(table.sequence_id, table.step),
    index('outgoing_emails_to').on(table.to_address),
    index('outgoing_emails_message_id').on(table.message_id),
    index('outgoing_emails_lead').on(table.lead_id),
    index('outgoing_emails_mailbox').on(table.mailbox_id, table.sent_at),
    index('outgoing_emails_status').on(table.status, table.scheduled_for),
  ],
);

export const inboundEmails = sqliteTable(
  'inbound_emails',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    mailbox_id: integer()
      .notNull()
      .references(() => mailboxes.id, { onDelete: 'cascade' }),
    uid: integer().notNull(),
    uid_validity: text().notNull(),
    message_id: text(),
    kind: text().notNull(),
    from_address: text(),
    subject: text(),
    excerpt: text(),
    lead_id: integer().references(() => leads.id, { onDelete: 'set null' }),
    sequence_id: integer().references(() => emailSequences.id, { onDelete: 'set null' }),
    received_at: text(),
    created_at: text().notNull(),
  },
  (table) => [
    unique('inbound_emails_message_unique').on(table.mailbox_id, table.uid_validity, table.uid),
  ],
);

export const sentEmails = sqliteTable(
  'sent_emails',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** null: a reply to someone who is not a client */
    lead_id: integer().references(() => leads.id, { onDelete: 'cascade' }),
    mailbox_id: integer().references(() => mailboxes.id, { onDelete: 'set null' }),
    /** Email of the automatic sequence; null for a click send */
    outgoing_id: integer().references(() => outgoingEmails.id, { onDelete: 'cascade' }),
    /** Line of the conversation; null until it has gone out */
    event_id: integer().references(() => leadEvents.id, { onDelete: 'set null' }),
    /** Several addresses: comma-separated */
    to_address: text().notNull(),
    message_id: text().notNull(),
    token: text().notNull(),
    created_at: text().notNull(),
    sent_at: text(),
    opened_at: text(),
    last_opened_at: text(),
    opens: integer().default(0).notNull(),
    maybe_opened_at: text(),
    /** 0: sent without an image, we won't know whether they open it */
    tracked: integer().default(1).notNull(),
  },
  (table) => [
    index('sent_emails_mailbox').on(table.mailbox_id, table.sent_at),
    index('sent_emails_event').on(table.event_id),
    index('sent_emails_lead').on(table.lead_id, table.sent_at),
    unique('sent_emails_message_id_unique').on(table.message_id),
    unique('sent_emails_token_unique').on(table.token),
  ],
);

export const sentEmailOpens = sqliteTable(
  'sent_email_opens',
  {
    id: integer().primaryKey(),
    sent_email_id: integer()
      .notNull()
      .references(() => sentEmails.id, { onDelete: 'cascade' }),
    at: text().notNull(),
  },
  (table) => [index('sent_email_opens_email').on(table.sent_email_id, table.at)],
);

export const mailImages = sqliteTable(
  'mail_images',
  {
    user_id: integer()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    address: text().notNull(),
    created_at: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.user_id, table.address], name: 'mail_images_pk' })],
);
