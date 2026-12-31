/** Les données d'un module. Une donnée qui parle d'un client suit ses droits : un commercial ne voit que les siens. */
import {
  assertLeadAccess,
  BadRequestError,
  ConflictError,
  currentUserId,
  db,
  getSale,
  NotFoundError,
  nowIso,
  salesScope,
  transaction,
} from '../../../sdk/server.js';

import { LIMITS, type AppClientField } from '../shared/app.js';

export type Scalar = string | number | boolean | null;
export type Data = Record<string, unknown>;
interface Row {
  id: number;
  data: string;
  lead_id: number | null;
  sale_id: number | null;
  created_by: number | null;
  author: string | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = `r.id, r.data, r.lead_id, r.sale_id, r.created_by, users.name AS author, r.created_at, r.updated_at`;
const FROM = 'FROM builder_records r LEFT JOIN users ON users.id = r.created_by';

/** Ce que la base ajoute, jamais écrit par le module */
const OWN = ['id', 'createdAt', 'updatedAt', 'createdBy'];
const toRecord = (row: Row) => ({
  ...(JSON.parse(row.data) as Data),
  clientId: row.lead_id,
  id: row.id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdBy: row.author && row.created_by ? { id: row.created_by, name: row.author } : null,
});

function visible(where: string[], params: Scalar[]): void {
  const scope = salesScope();
  if (scope === null) {
    where.push('(r.lead_id IS NULL OR r.lead_id IN (SELECT id FROM live_leads))');
    return;
  }
  where.push(
    '(r.lead_id IS NULL OR r.lead_id IN (SELECT id FROM live_leads WHERE assigned_user_id = ?))',
    `(r.sale_id IS NULL OR r.sale_id IN (
      SELECT sales.id FROM sales JOIN live_leads ON live_leads.id = lead_id WHERE assigned_user_id = ?))`,
  );
  params.push(scope, scope);
}

/** Une clé de données n'entre jamais telle quelle dans une requête : son chemin est un paramètre */
const pathOf = (key: string) => `$.${JSON.stringify(key)}`;
const bound = (value: Scalar) => (typeof value === 'boolean' ? Number(value) : value);

export interface Listing {
  collection: string;
  clientId?: number;
  where?: Record<string, Scalar>;
  sort?: string;
  desc: boolean;
  limit: number;
  offset: number;
}
function filtered(appId: string, { collection, clientId, where: match = {} }: Partial<Listing>) {
  const where = ['r.app_id = ?', 'r.collection = ?'];
  const params: Scalar[] = [appId, collection!];
  visible(where, params);
  if (clientId !== undefined) {
    where.push('r.lead_id = ?');
    params.push(clientId);
  }
  for (const [key, value] of Object.entries(match)) {
    where.push('json_extract(r.data, ?) IS ?');
    params.push(pathOf(key), bound(value));
  }
  return { sql: `WHERE ${where.join(' AND ')}`, params: params as (string | number | null)[] };
}

const SORTS: Record<string, string> = {
  id: 'r.id',
  createdAt: 'r.created_at',
  updatedAt: 'r.updated_at',
};
export function listRecords(appId: string, listing: Listing) {
  const { sql, params } = filtered(appId, listing);
  const way = listing.desc ? 'DESC' : 'ASC';
  const { sort } = listing;
  const known = sort ? SORTS[sort] : 'r.id';
  const rows = db()
    .prepare(
      `SELECT ${COLUMNS} ${FROM} ${sql} ORDER BY ${known ?? 'json_extract(r.data, ?)'} ${way}, r.id ${way} LIMIT ? OFFSET ?`,
    )
    .all(
      ...params,
      ...(known ? [] : [pathOf(sort!)]),
      listing.limit,
      listing.offset,
    ) as unknown as Row[];
  return rows.map(toRecord);
}
export function countRecords(appId: string, listing: Partial<Listing>): number {
  const { sql, params } = filtered(appId, listing);
  return (
    db()
      .prepare(`SELECT COUNT(*) AS n ${FROM} ${sql}`)
      .get(...params) as { n: number }
  ).n;
}
export const countAll = (appId: string): number =>
  (
    db().prepare('SELECT COUNT(*) AS n FROM builder_records WHERE app_id = ?').get(appId) as {
      n: number;
    }
  ).n;

/** Ce que garde un module, sans une seule valeur : « jobs : { title: string, step: string } » */
export function shapesOf(appId: string): string[] {
  const rows = db()
    .prepare(
      `SELECT collection, data FROM builder_records WHERE id IN (
         SELECT MAX(id) FROM builder_records WHERE app_id = ? GROUP BY collection)
       ORDER BY collection LIMIT 20`,
    )
    .all(appId) as { collection: string; data: string }[];
  return rows.map(({ collection, data }) => {
    const fields = Object.entries(JSON.parse(data) as Data)
      .slice(0, 40)
      .map(
        ([key, value]) =>
          `${key}: ${Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value}`,
      );
    return `${collection} : { ${fields.join(', ')} }`;
  });
}

/* ---- Dans la liste des clients (`clientFields`) ---------------------------------------------------------------------------- */

/** Ce que le module sait d'un client, champ par champ */
export function clientValues(
  appId: string,
  fields: readonly AppClientField[],
  leadId: number,
): Record<string, string[]> {
  const rows = db()
    .prepare(
      'SELECT collection, data FROM builder_records WHERE lead_id = ? AND app_id = ? ORDER BY id LIMIT 50',
    )
    .all(leadId, appId) as { collection: string; data: string }[];
  const records = rows.map(({ collection, data }) => ({
    collection,
    data: JSON.parse(data) as Data,
  }));
  const shown = (data: Data, { link, value }: AppClientField) =>
    shownText(link ? linked(appId, link.collection, data[link.field])?.[value] : data[value]);
  return Object.fromEntries(
    fields.map((field) => [
      field.key,
      [
        ...new Set(
          records
            .filter(({ collection }) => collection === field.collection)
            .flatMap(({ data }) => shown(data, field)),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    ]),
  );
}
function linked(appId: string, collection: string, id: unknown): Data | null {
  if (typeof id !== 'number') return null;
  const row = db()
    .prepare('SELECT data FROM builder_records WHERE id = ? AND app_id = ? AND collection = ?')
    .get(id, appId, collection) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Data) : null;
}
/** 80 caractères : ce que garde une liste enregistrée */
const shownText = (value: unknown): string[] =>
  (typeof value === 'string' && value.trim()) || typeof value === 'number'
    ? [String(value).slice(0, 80)]
    : [];
/** Toutes ses valeurs chez les clients que la personne voit, pour un filtre */
export function fieldValues(
  appId: string,
  { collection, link, value }: Pick<AppClientField, 'collection' | 'link' | 'value'>,
): string[] {
  const { sql, params } = filtered(appId, { collection });
  const join = link
    ? 'JOIN builder_records l ON l.app_id = r.app_id AND l.collection = ? AND l.id = json_extract(r.data, ?)'
    : '';
  const rows = db()
    .prepare(
      `SELECT DISTINCT json_extract(${link ? 'l' : 'r'}.data, ?) AS value ${FROM} ${join} ${sql} AND r.lead_id IS NOT NULL LIMIT 500`,
    )
    .all(pathOf(value), ...(link ? [link.collection, pathOf(link.field)] : []), ...params) as {
    value: unknown;
  }[];
  return [...new Set(rows.flatMap((row) => shownText(row.value)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

function rowOf(appId: string, collection: string, id: number): Row {
  const where = ['r.app_id = ?', 'r.collection = ?', 'r.id = ?'];
  const params: Scalar[] = [appId, collection, id];
  visible(where, params);
  const row = db()
    .prepare(`SELECT ${COLUMNS} ${FROM} WHERE ${where.join(' AND ')}`)
    .get(...(params as (string | number)[]));
  if (!row) throw new NotFoundError(`« ${collection} » n’a pas de donnée n° ${id}.`);
  return row as unknown as Row;
}
export const getRecord = (appId: string, collection: string, id: number) =>
  toRecord(rowOf(appId, collection, id));

export const saleOf = (appId: string, collection: string, id: number): number | null =>
  rowOf(appId, collection, id).sale_id;

/** Le client à part, le reste en JSON. Une vente reste dans les deux : sa colonne fait partir la donnée avec elle. */
function split(
  data: Data,
  before?: Row,
): { leadId: number | null; saleId: number | null; text: string } {
  const { clientId, ...rest } = data;
  for (const key of OWN) delete rest[key];
  let leadId: number | null = null;
  if (clientId !== null && clientId !== undefined) {
    if (typeof clientId !== 'number' || !Number.isInteger(clientId) || clientId < 1)
      throw new BadRequestError('clientId doit être le numéro d’un client.');
    assertLeadAccess(clientId);
    leadId = clientId;
  }
  const saleId = Number.isInteger(rest.saleId) ? Number(rest.saleId) : null;
  if (saleId !== null && saleId !== before?.sale_id) getSale(saleId, salesScope());
  const text = JSON.stringify(rest);
  if (Buffer.byteLength(text) > LIMITS.recordBytes)
    throw new BadRequestError('Cette donnée est trop lourde.');
  return { leadId, saleId, text };
}

export function createRecords(appId: string, collection: string, items: readonly Data[]) {
  if (countAll(appId) + items.length > LIMITS.records)
    throw new ConflictError(`Un module garde ${LIMITS.records} données au plus.`);
  const now = nowIso();
  return transaction(() =>
    items.map((item) => {
      const { leadId, saleId, text } = split(item);
      const { lastInsertRowid } = db()
        .prepare(
          `INSERT INTO builder_records (app_id, collection, lead_id, sale_id, data, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(appId, collection, leadId, saleId, text, currentUserId(), now, now);
      return getRecord(appId, collection, Number(lastInsertRowid));
    }),
  );
}

/** Ce qui n'est pas donné ne change pas ; null efface la valeur. `since` : son updatedAt, tel qu'on l'a lu. */
export function updateRecord(
  appId: string,
  collection: string,
  id: number,
  changes: Data,
  since?: string,
) {
  return transaction(() => {
    const row = rowOf(appId, collection, id);
    if (since !== undefined && since !== row.updated_at)
      throw new ConflictError(
        'Quelqu’un vient de changer ça. Recharge la page pour repartir de là.',
      );
    const { leadId, saleId, text } = split({ ...toRecord(row), ...changes }, row);
    db()
      .prepare(
        'UPDATE builder_records SET data = ?, lead_id = ?, sale_id = ?, updated_at = ? WHERE id = ?',
      )
      .run(text, leadId, saleId, nowIso(), id);
    return getRecord(appId, collection, id);
  });
}
export function removeRecord(appId: string, collection: string, id: number): void {
  rowOf(appId, collection, id);
  db().prepare('DELETE FROM builder_records WHERE id = ?').run(id);
}

/** Ce qu'il garde sur une vente */
export const saleData = (appId: string, saleId: number): Data[] =>
  (
    db()
      .prepare('SELECT data FROM builder_records WHERE sale_id = ? AND app_id = ? ORDER BY id')
      .all(saleId, appId) as { data: string }[]
  ).map(({ data }) => JSON.parse(data) as Data);

/** Toutes ses données, pour en garder une copie */
export function exportRecords(appId: string): Record<string, unknown[]> {
  const rows = db()
    .prepare(`SELECT ${COLUMNS}, r.collection ${FROM} WHERE r.app_id = ? ORDER BY r.id`)
    .all(appId) as unknown as (Row & { collection: string })[];
  const all: Record<string, unknown[]> = {};
  for (const row of rows) (all[row.collection] ??= []).push(toRecord(row));
  return all;
}
