/**
 * Ce que l'assistant peut lire. Ses requêtes SQL ne touchent jamais la vraie base : elles tournent sur une copie en
 * mémoire qui ne contient que ces tables et ces colonnes, limitées aux clients du compte. Mots de passe, sessions, clés,
 * boîtes d'envoi n'y sont pas, donc aucune requête ne peut les atteindre. Les modules ajoutent les leurs (`ai.tables`).
 */
import { DatabaseSync } from 'node:sqlite';

import { dayKey, type AssistantTable } from '../../../sdk/shared.js';

/** Un client que la personne suit, et qui n'est pas supprimé */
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

/** `kinds` : types d'établissements des modules allumés (« studio, venue ») */
export const clientsAbout = (kinds: string): string =>
  `clients(${CLIENT_COLUMNS.join(', ')}) : une ligne par client ou prospect. activity : ${kinds} ou null. stage : to_call (à appeler), to_email (e-mail à envoyer), waiting (en attente), replied (a répondu), won (client), closed (perdu), other. also_statuses : ses autres statuts, vrais en même temps que status (« Pas intéressé » et « Contacté par e-mail »), séparés par des virgules, null s'il n'en a pas. link_sent_at : date où il a reçu le lien de ce qu'on a fait pour lui, null s'il ne l'a pas ; c'est indépendant du statut (on peut être intéressé ou pas intéressé avec le lien envoyé). next_step : call, email, reply ou meeting (rendez-vous), la prochaine chose à faire ; next_step_at null veut dire dès que possible. to_do_today = 1 : dans « À faire » aujourd'hui, en retard compris (les jamais appelés n'y sont pas : never_called = 1). capacity : plus grande salle, en personnes. notes : mémo.`;

export const TABLES: readonly AssistantTable[] = [
  {
    name: 'client_records',
    about:
      'client_records(client_id, record) : fiche lue sur son site, en JSON : description, address, country, phones[], emails[], contactName, siret, legalName, instagram, amenities[], rooms[{name, capacity, surfaceM2, equipment[], prices[{label, durationMin, priceCents}]}], openingHours[], notes[] (ce qui manque). À lire avec json_extract et json_each.',
    sql: `SELECT id AS client_id, record_json AS record FROM app.leads WHERE json_valid(record_json) AND ${mine('id')}`,
  },
  {
    name: 'website_pages',
    about: 'website_pages(client_id, url, title, text) : texte des pages lues sur son site.',
    sql: `SELECT lead_id AS client_id, url, title, text FROM app.pages WHERE ${mine('lead_id')}`,
  },
  {
    name: 'calls',
    about:
      'calls(id, client_id, at, outcome, note, person) : appels passés. outcome : pas_de_reponse, rappeler, interesse, pas_interesse, autre.',
    sql: `SELECT c.id, c.lead_id AS client_id, c.at, c.outcome, CASE WHEN c.include_in_ai = 1 THEN c.note END AS note, u.name AS person
      FROM app.call_logs c LEFT JOIN app.users u ON u.id = c.user_id WHERE ${mine('c.lead_id')}`,
  },
  {
    name: 'events',
    about:
      'events(id, client_id, at, kind, detail, recipients, person) : journal. kind : note (note interne), status_note (JSON : note et label du statut), message_sent (e-mail libre envoyé à la main : objet puis texte), email_sent (un des quatre e-mails de la suite envoyé), email_reply (sa réponse), email_bounced (adresse refusée), email_unsubscribe, meeting_booked, assigned…',
    sql: `SELECT e.id, e.lead_id AS client_id, e.at, e.kind, CASE WHEN e.include_in_ai = 1 THEN e.detail END AS detail, e.recipients, u.name AS person
      FROM app.lead_events e LEFT JOIN app.users u ON u.id = e.user_id WHERE ${mine('e.lead_id')}`,
  },
  {
    name: 'meetings',
    about:
      'meetings(client_id, at, place, contact_name, note, status) : rendez-vous. place : lien de la visio ou adresse. status : planned (à venir, ou passé sans issue notée), held (a eu lieu), missed (il n’est pas venu).',
    sql: `SELECT lead_id AS client_id, at, place, contact_name, note, status FROM app.meetings WHERE ${mine('lead_id')}`,
  },
  {
    name: 'planned_emails',
    about:
      'planned_emails(client_id, kind, subject, body, sent_at) : les quatre e-mails de la suite (email_after_call, follow_up_1, follow_up_2, last_message) et le script d’appel. sent_at null : écrit, pas envoyé.',
    sql: `SELECT lead_id AS client_id, kind, subject, body, sent_at FROM app.texts WHERE ${mine('lead_id')}`,
  },
  {
    name: 'automatic_emails',
    about:
      'automatic_emails(client_id, step, status, to_address, subject, scheduled_for, sent_at, dry_run, error) : envois automatiques. dry_run = 1 : essai, rien n’est vraiment parti.',
    sql: `SELECT lead_id AS client_id, step, status, to_address, subject, scheduled_for, sent_at, dry_run, error FROM app.outgoing_emails WHERE ${mine('lead_id')}`,
  },
  {
    name: 'email_opens',
    about:
      'email_opens(client_id, event_id, to_address, sent_at, opened_at, last_opened_at, opens, maybe_opened_at) : chaque e-mail envoyé par Décroche avec suivi, et ses ouvertures (event_id : sa ligne dans events). opened_at null : pas ouvert, ou images bloquées, on ne peut pas trancher. maybe_opened_at : image chargée par une machine (Apple Mail, antispam). Les e-mails partis sans suivi, ou d’une autre messagerie, n’y sont pas.',
    sql: `SELECT lead_id AS client_id, event_id, to_address, sent_at, opened_at, last_opened_at, opens, maybe_opened_at FROM app.sent_emails WHERE tracked = 1 AND lead_id IS NOT NULL AND sent_at IS NOT NULL AND ${mine('lead_id')}`,
  },
  {
    name: 'client_tags',
    about: 'client_tags(client_id, tag) : tags posés sur les clients.',
    sql: `SELECT l.lead_id AS client_id, t.label AS tag FROM app.lead_tag_links l JOIN app.lead_tags t ON t.id = l.tag_id WHERE ${mine('l.lead_id')}`,
  },
  {
    name: 'client_products',
    about:
      'client_products(client_id, product_id, product, fields) : ce qu’on compte lui vendre, avant la vente. fields : JSON, valeur par identifiant de champ du produit (ex. le lien du site déjà fait).',
    sql: `SELECT l.id AS client_id, p.id AS product_id, p.name AS product, json_extract(l.sales_plan, '$.values') AS fields
      FROM app.leads l, json_each(l.sales_plan, '$.productIds') j JOIN app.products p ON p.id = j.value
      WHERE json_valid(l.sales_plan) AND ${mine('l.id')}`,
  },
  {
    name: 'products',
    about:
      'products(id, name, description, price_min_cents, price_max_cents, billing, archived, fields) : catalogue. billing : once, monthly, yearly.',
    sql: 'SELECT id, name, description, price_min_cents, price_max_cents, billing, archived, fields_json AS fields FROM app.products',
  },
  {
    name: 'sales',
    about:
      'sales(id, client_id, client_name, status, sold_on, deposit_percent, notes, created_at) : ventes. status : proposed (proposé), sold (vendu), in_progress, delivered (livré), ended (arrêté), lost (perdu).',
    sql: `SELECT id, CASE WHEN ${mine('lead_id')} THEN lead_id END AS client_id, client_name, status, sold_on, deposit_percent, notes, created_at FROM app.sales WHERE $MY_SALE(lead_id)`,
  },
  {
    name: 'sale_lines',
    about:
      'sale_lines(sale_id, product_id, label, amount_cents, billing) : lignes des ventes. Le chiffre d’affaires se calcule ici ; ne mélange pas once, monthly et yearly.',
    sql: `SELECT s.id AS sale_id, json_extract(j.value, '$.productId') AS product_id, json_extract(j.value, '$.label') AS label,
      json_extract(j.value, '$.amountCents') AS amount_cents, json_extract(j.value, '$.billing') AS billing
      FROM app.sales s, json_each(s.lines) j WHERE $MY_SALE(s.lead_id)`,
  },
  {
    name: 'payments',
    about:
      'payments(sale_id, amount_cents, recurring, paid_on, note) : argent encaissé. recurring = 1 : abonnement.',
    sql: 'SELECT sale_id, amount_cents, recurring, paid_on, note FROM app.sale_payments',
    adminOnly: true,
  },
  {
    name: 'quotes',
    about:
      'quotes(id, sale_id, number, issued_on, valid_until, content, signed) : devis. content : JSON avec client et lines.',
    sql: `SELECT q.id, q.sale_id, q.number, q.issued_on, q.valid_until, json_remove(q.content, '$.seller') AS content,
      EXISTS (SELECT 1 FROM app.signed_sale_documents d WHERE d.quote_id = q.id) AS signed FROM app.sale_quotes q`,
    adminOnly: true,
  },
  {
    name: 'statuses',
    about: 'statuses(key, label, role, position) : statuts possibles.',
    sql: 'SELECT key, label, role, position FROM app.lead_statuses',
  },
  {
    name: 'people',
    about:
      'people(id, name, role, active) : comptes de l’équipe. role : admin ou sales (commercial).',
    sql: 'SELECT id, name, role, active FROM app.users WHERE $ME(id)',
  },
  {
    name: 'ai_costs',
    about: 'ai_costs(at, purpose, model, client_id, search_id, cost_usd) : ce que l’IA a coûté.',
    sql: 'SELECT created_at AS at, purpose, model, lead_id AS client_id, search_id, cost_usd FROM app.claude_usage',
    adminOnly: true,
  },
  {
    name: 'do_not_contact',
    about:
      'do_not_contact(kind, value, reason, created_at) : adresses, domaines, numéros et SIRET à ne plus jamais contacter.',
    sql: 'SELECT kind, value, reason, created_at FROM app.do_not_contact',
    adminOnly: true,
  },
];

/** `more` : les tables des modules allumés. Une table du même nom que la nôtre ne la remplace pas. */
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
  /** Déjà choisies pour ce compte (tablesFor) */
  tables: AssistantTable[];
  /** Compte commercial ; null : administrateur, tout */
  scope: number | null;
  timeZone: string;
}

/**
 * Condition d'accès, écrite en dur : `scope` est un nombre. Les ventes d'un client supprimé restent dans le chiffre
 * d'affaires d'un administrateur ; tout le reste part avec lui.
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
      // Celle d'un module mal écrite : l'assistant répond sans elle
      if (TABLES.some((table) => table.name === name)) throw error;
    }
  }
  memory.exec('DETACH app');
  memory.exec(`CREATE TABLE clients (${CLIENT_COLUMNS.join(', ')})`);
  const insert = memory.prepare(
    `INSERT INTO clients VALUES (${CLIENT_COLUMNS.map(() => '?').join(', ')})`,
  );
  for (const row of clients) insert.run(...CLIENT_COLUMNS.map((column) => row[column]));

  // Un jour civil pour la personne qui demande : « hier » ne dépend pas de l'heure du serveur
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
  /** Il y en avait plus */
  truncated: boolean;
}

const MAX_ROWS = 300;
const MAX_CHARS = 40_000;
const MAX_CELL = 3000;
const READS = /^\s*(?:(?:--[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)*(?:select|with)\b/i;

export function runQuery(database: DatabaseSync, sql: string): QueryResult {
  if (!READS.test(sql)) throw new Error('Une seule requête, qui commence par SELECT ou WITH.');
  const rows: QueryResult['rows'] = [];
  let columns: string[] = [];
  let size = 0;
  for (const raw of database.prepare(sql).iterate()) {
    const row = raw as Record<string, unknown>;
    if (rows.length >= MAX_ROWS || size > MAX_CHARS) return { columns, rows, truncated: true };
    if (!rows.length) columns = Object.keys(row);
    const cells = Object.values(row).map((value) => {
      if (value === null || typeof value === 'number') return value;
      const text = value instanceof Uint8Array ? '(fichier)' : String(value);
      return text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text;
    });
    size += JSON.stringify(cells).length;
    rows.push(cells);
  }
  return { columns, rows, truncated: false };
}
