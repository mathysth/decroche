/**
 * What the assistant can read. Its SQL queries never touch the real database: they run on an in-memory copy holding
 * only these tables and columns, limited to the account's clients. Passwords, sessions, keys and sending mailboxes are
 * not in it, so no query can reach them. Modules add their own (`ai.tables`).
 */
import { DatabaseSync } from 'node:sqlite';

import { dayKey, type AssistantTable } from '../../../sdk/shared.js';

/** A client the person follows, who is not deleted */
const mine = (column: string) => `$MINE(${column})`;

export const CLIENT_COLUMNS = [
  'id',
  'name',
  'activity',
  'city',
  'website',
  'email',
  'all_emails',
  'phone',
  'contact_name',
  'capacity',
  'status_key',
  'status',
  'also_statuses',
  'link_sent_at',
  'stage',
  'next_step',
  'next_step_at',
  'to_do_today',
  'never_called',
  'last_contact_at',
  'last_call_at',
  'reply_at',
  'reply_excerpt',
  'assigned_to_id',
  'assigned_to',
  'source',
  'fit_score',
  'notes',
  'created_at',
  'updated_at',
] as const;
export type ClientRow = Record<(typeof CLIENT_COLUMNS)[number], string | number | null>;

/** `kinds`: establishment types of the enabled modules (“studio, venue”) */
export const clientsAbout = (kinds: string): string =>
  `clients(${CLIENT_COLUMNS.join(', ')}): one row per client, sold to or not. activity: ${kinds} or null. stage: to_call, to_email (email to send), waiting, replied, won (client), closed (lost), other. also_statuses: their other statuses, true at the same time as status (“Not interested” and “Contacted by email”), separated by commas, null if there are none. link_sent_at: date they received the link to what we made for them, null if they do not have it; it is independent of the status (they can be interested or not interested with the link sent). next_step: call, email, reply or meeting, the next thing to do; a null next_step_at means as soon as possible. to_do_today = 1: in “To do” today, overdue included (those never called are not in it: never_called = 1). capacity: largest room, in people. notes: memo.`;

export const TABLES: readonly AssistantTable[] = [
  {
    name: 'client_records',
    about:
      'client_records(client_id, record): record read from their website, as JSON: description, address, country, phones[], emails[], contactName, siret, legalName, instagram, amenities[], rooms[{name, capacity, surfaceM2, equipment[], prices[{label, durationMin, priceCents}]}], openingHours[], notes[] (what is missing). Read it with json_extract and json_each.',
    sql: `SELECT id AS client_id, record_json AS record FROM app.leads WHERE json_valid(record_json) AND ${mine('id')}`,
  },
  {
    name: 'website_pages',
    about: 'website_pages(client_id, url, title, text): text of the pages read on their website.',
    sql: `SELECT lead_id AS client_id, url, title, text FROM app.pages WHERE ${mine('lead_id')}`,
  },
  {
    name: 'calls',
    about:
      'calls(id, client_id, at, outcome, note, person): calls made. outcome: no_answer, call_back, interested, not_interested, other.',
    sql: `SELECT c.id, c.lead_id AS client_id, c.at, c.outcome, CASE WHEN c.include_in_ai = 1 THEN c.note END AS note, u.name AS person
      FROM app.call_logs c LEFT JOIN app.users u ON u.id = c.user_id WHERE ${mine('c.lead_id')}`,
  },
  {
    name: 'events',
    about:
      'events(id, client_id, at, kind, detail, recipients, person): log. kind: note (internal note), status_note (JSON: note and label of the status), message_sent (free-form email sent by hand: subject then text), email_sent (one of the four emails in the sequence was sent), email_reply (their reply), email_bounced (address rejected), email_unsubscribe, meeting_booked, assigned…',
    sql: `SELECT e.id, e.lead_id AS client_id, e.at, e.kind, CASE WHEN e.include_in_ai = 1 THEN e.detail END AS detail, e.recipients, u.name AS person
      FROM app.lead_events e LEFT JOIN app.users u ON u.id = e.user_id WHERE ${mine('e.lead_id')}`,
  },
  {
    name: 'meetings',
    about:
      'meetings(client_id, at, place, contact_name, note, status): meetings. place: video call link or address. status: planned (upcoming, or past with no outcome recorded), held (took place), missed (they did not come).',
    sql: `SELECT lead_id AS client_id, at, place, contact_name, note, status FROM app.meetings WHERE ${mine('lead_id')}`,
  },
  {
    name: 'planned_emails',
    about:
      'planned_emails(client_id, kind, subject, body, sent_at): the four emails in the sequence (email_after_call, follow_up_1, follow_up_2, last_message) and the call script. sent_at null: written, not sent.',
    sql: `SELECT lead_id AS client_id, kind, subject, body, sent_at FROM app.texts WHERE ${mine('lead_id')}`,
  },
  {
    name: 'automatic_emails',
    about:
      'automatic_emails(client_id, step, status, to_address, subject, scheduled_for, sent_at, dry_run, error): automatic sending. dry_run = 1: a trial, nothing was really sent.',
    sql: `SELECT lead_id AS client_id, step, status, to_address, subject, scheduled_for, sent_at, dry_run, error FROM app.outgoing_emails WHERE ${mine('lead_id')}`,
  },
  {
    name: 'email_opens',
    about:
      'email_opens(client_id, event_id, to_address, sent_at, opened_at, last_opened_at, opens, maybe_opened_at): every email sent by Décroche with tracking, and its opens (event_id: its row in events). opened_at null: not opened, or images blocked, there is no way to tell. maybe_opened_at: image loaded by a machine (Apple Mail, spam filter). Emails sent without tracking, or from another mailbox, are not in it.',
    sql: `SELECT lead_id AS client_id, event_id, to_address, sent_at, opened_at, last_opened_at, opens, maybe_opened_at FROM app.sent_emails WHERE tracked = 1 AND lead_id IS NOT NULL AND sent_at IS NOT NULL AND ${mine('lead_id')}`,
  },
  {
    name: 'client_tags',
    about: 'client_tags(client_id, tag): tags put on clients.',
    sql: `SELECT l.lead_id AS client_id, t.label AS tag FROM app.lead_tag_links l JOIN app.lead_tags t ON t.id = l.tag_id WHERE ${mine('l.lead_id')}`,
  },
  {
    name: 'client_products',
    about:
      'client_products(client_id, product_id, product, fields): what we plan to sell them, before the sale. fields: JSON, value by product field id (e.g. the link to the website already made).',
    sql: `SELECT l.id AS client_id, p.id AS product_id, p.name AS product, json_extract(l.sales_plan, '$.values') AS fields
      FROM app.leads l, json_each(l.sales_plan, '$.productIds') j JOIN app.products p ON p.id = j.value
      WHERE json_valid(l.sales_plan) AND ${mine('l.id')}`,
  },
  {
    name: 'products',
    about:
      'products(id, name, description, price_min_cents, price_max_cents, billing, archived, fields): catalogue. billing: once, monthly, yearly.',
    sql: 'SELECT id, name, description, price_min_cents, price_max_cents, billing, archived, fields_json AS fields FROM app.products',
  },
  {
    name: 'sales',
    about:
      'sales(id, client_id, client_name, status, sold_on, deposit_percent, notes, created_at): sales. status: proposed, sold, in_progress, delivered, ended (stopped), lost.',
    sql: `SELECT id, CASE WHEN ${mine('lead_id')} THEN lead_id END AS client_id, client_name, status, sold_on, deposit_percent, notes, created_at FROM app.sales WHERE $MY_SALE(lead_id)`,
  },
  {
    name: 'sale_lines',
    about:
      'sale_lines(sale_id, product_id, label, amount_cents, billing): lines of the sales. Revenue is calculated here; do not mix once, monthly and yearly.',
    sql: `SELECT s.id AS sale_id, json_extract(j.value, '$.productId') AS product_id, json_extract(j.value, '$.label') AS label,
      json_extract(j.value, '$.amountCents') AS amount_cents, json_extract(j.value, '$.billing') AS billing
      FROM app.sales s, json_each(s.lines) j WHERE $MY_SALE(s.lead_id)`,
  },
  {
    name: 'payments',
    about:
      'payments(sale_id, amount_cents, recurring, paid_on, note): money received. recurring = 1: subscription.',
    sql: 'SELECT sale_id, amount_cents, recurring, paid_on, note FROM app.sale_payments',
    adminOnly: true,
  },
  {
    name: 'quotes',
    about:
      'quotes(id, sale_id, number, issued_on, valid_until, content, signed): quotes. content: JSON with client and lines.',
    sql: `SELECT q.id, q.sale_id, q.number, q.issued_on, q.valid_until, json_remove(q.content, '$.seller') AS content,
      EXISTS (SELECT 1 FROM app.signed_sale_documents d WHERE d.quote_id = q.id) AS signed FROM app.sale_quotes q`,
    adminOnly: true,
  },
  {
    name: 'statuses',
    about: 'statuses(key, label, role, position): possible statuses.',
    sql: 'SELECT key, label, role, position FROM app.lead_statuses',
  },
  {
    name: 'people',
    about:
      'people(id, name, role, active): the team’s accounts. role: admin or sales (salesperson).',
    sql: 'SELECT id, name, role, active FROM app.users WHERE $ME(id)',
  },
  {
    name: 'ai_costs',
    about: 'ai_costs(at, purpose, model, client_id, search_id, cost_usd): what the AI has cost.',
    sql: 'SELECT created_at AS at, purpose, model, lead_id AS client_id, search_id, cost_usd FROM app.claude_usage',
    adminOnly: true,
  },
  {
    name: 'do_not_contact',
    about:
      'do_not_contact(kind, value, reason, created_at): addresses, domains, phone numbers and SIRET numbers never to contact again.',
    sql: 'SELECT kind, value, reason, created_at FROM app.do_not_contact',
    adminOnly: true,
  },
];

/** `more`: the tables of the enabled modules. A table with the same name as ours does not replace it. */
export function tablesFor(admin: boolean, more: readonly AssistantTable[]): AssistantTable[] {
  const taken = new Set(['clients', ...TABLES.map(({ name }) => name)]);
  const own = more.filter(({ name }) => {
    if (taken.has(name) || !/^[a-z][a-z0-9_]{0,59}$/.test(name)) return false;
    taken.add(name);
    return true;
  });
  return [...TABLES, ...own].filter((table) => admin || !table.adminOnly);
}

export interface SnapshotInput {
  path: string;
  clients: ClientRow[];
  /** Already chosen for this account (tablesFor) */
  tables: AssistantTable[];
  /** Salesperson account; null: administrator, everything */
  scope: number | null;
  timeZone: string;
}

/**
 * Access condition, hardcoded: `scope` is a number. Sales of a deleted client stay in an administrator's revenue;
 * everything else goes with the client.
 */
export function scoped(sql: string, scope: number | null): string {
  const live = 'SELECT id FROM app.live_leads';
  if (scope === null)
    return sql
      .replace(/\$(?:MY_SALE|ME)\([\w.]+\)/g, '1')
      .replace(/\$MINE\(([\w.]+)\)/g, `$1 IN (${live})`);
  const id = Math.trunc(scope);
  return sql
    .replace(/\$(?:MINE|MY_SALE)\(([\w.]+)\)/g, `$1 IN (${live} WHERE assigned_user_id = ${id})`)
    .replace(/\$ME\(([\w.]+)\)/g, `$1 = ${id}`);
}

const fold = (value: unknown): string | null =>
  value === null || value === undefined
    ? null
    : String(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function buildSnapshot({
  path,
  clients,
  tables,
  scope,
  timeZone,
}: SnapshotInput): DatabaseSync {
  const memory = new DatabaseSync(':memory:');
  memory.exec(`ATTACH '${path.replaceAll("'", "''")}' AS app`);
  for (const { name, sql } of tables) {
    try {
      memory.exec(`CREATE TABLE main.${name} AS ${scoped(sql, scope)}`);
    } catch (error) {
      // That of a badly written module: the assistant answers without it
      if (TABLES.some((table) => table.name === name)) throw error;
    }
  }
  memory.exec('DETACH app');
  memory.exec(`CREATE TABLE clients (${CLIENT_COLUMNS.join(', ')})`);
  const insert = memory.prepare(
    `INSERT INTO clients VALUES (${CLIENT_COLUMNS.map(() => '?').join(', ')})`,
  );
  for (const row of clients) insert.run(...CLIENT_COLUMNS.map((column) => row[column]));

  // A calendar day for the person asking: “yesterday” does not depend on the server's time
  memory.function('day', { deterministic: true }, (value) => {
    if (value === null) return null;
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : dayKey(date, timeZone);
  });
  memory.function('fold', { deterministic: true }, fold);
  memory.exec('PRAGMA hard_heap_limit = 268435456; PRAGMA query_only = ON;');
  return memory;
}

export interface QueryResult {
  columns: string[];
  rows: (string | number | null)[][];
  /** There were more */
  truncated: boolean;
}

const MAX_ROWS = 300;
const MAX_CHARS = 40_000;
const MAX_CELL = 3000;
const READS = /^\s*(?:(?:--[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)*(?:select|with)\b/i;

export function runQuery(database: DatabaseSync, sql: string): QueryResult {
  if (!READS.test(sql)) throw new Error('A single query, starting with SELECT or WITH.');
  const rows: QueryResult['rows'] = [];
  let columns: string[] = [];
  let size = 0;
  for (const raw of database.prepare(sql).iterate()) {
    const row = raw as Record<string, unknown>;
    if (rows.length >= MAX_ROWS || size > MAX_CHARS) return { columns, rows, truncated: true };
    if (!rows.length) columns = Object.keys(row);
    const cells = Object.values(row).map((value) => {
      if (value === null || typeof value === 'number') return value;
      const text = value instanceof Uint8Array ? '(file)' : String(value);
      return text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text;
    });
    size += JSON.stringify(cells).length;
    rows.push(cells);
  }
  return { columns, rows, truncated: false };
}
