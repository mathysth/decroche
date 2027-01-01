/** A module's data. Data about a client follows their access rights: a salesperson only sees their own. */
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  max,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';

import { jsonValue, liveLeads, sales, users } from '../../../sdk/database.js';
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
import { builderRecords } from './schema.js';

export type Scalar = string | number | boolean | null;
export type Data = Record<string, unknown>;

const COLUMNS = {
  id: builderRecords.id,
  data: builderRecords.data,
  lead_id: builderRecords.lead_id,
  sale_id: builderRecords.sale_id,
  created_by: builderRecords.created_by,
  author: users.name,
  created_at: builderRecords.created_at,
  updated_at: builderRecords.updated_at,
};
type Row = Pick<typeof builderRecords.$inferSelect, Exclude<keyof typeof COLUMNS, 'author'>> & {
  author: string | null;
};

/** What the database adds, never written by the module */
const OWN = ['id', 'createdAt', 'updatedAt', 'createdBy'];
const toRecord = (row: Row) => ({
  ...(JSON.parse(row.data) as Data),
  clientId: row.lead_id,
  id: row.id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdBy: row.author && row.created_by ? { id: row.created_by, name: row.author } : null,
});

function visible(): SQL | undefined {
  const scope = salesScope();
  const clients = db()
    .select({ id: liveLeads.id })
    .from(liveLeads)
    .where(scope === null ? undefined : eq(liveLeads.assigned_user_id, scope));
  const ofTheirClients = or(
    isNull(builderRecords.lead_id),
    inArray(builderRecords.lead_id, clients),
  );
  if (scope === null) return ofTheirClients;
  const theirSales = db()
    .select({ id: sales.id })
    .from(sales)
    .innerJoin(liveLeads, eq(liveLeads.id, sales.lead_id))
    .where(eq(liveLeads.assigned_user_id, scope));
  return and(
    ofTheirClients,
    or(isNull(builderRecords.sale_id), inArray(builderRecords.sale_id, theirSales)),
  );
}

/** A data key never goes into a query as is: its path is a parameter */
const pathOf = (key: string) => `$.${JSON.stringify(key)}`;
const bound = (value: Scalar) => (typeof value === 'boolean' ? Number(value) : value);
const valueAt = (data: SQLWrapper, key: string) => jsonValue(data, pathOf(key));

export interface Listing {
  collection: string;
  clientId?: number;
  where?: Record<string, Scalar>;
  sort?: string;
  desc: boolean;
  limit: number;
  offset: number;
}
function filtered(appId: string, { collection, clientId, where = {} }: Partial<Listing>) {
  return and(
    eq(builderRecords.app_id, appId),
    eq(builderRecords.collection, collection!),
    visible(),
    clientId === undefined ? undefined : eq(builderRecords.lead_id, clientId),
    // `IS`, not `=`: null finds the entries without this value
    ...Object.entries(where).map(
      ([key, value]) => sql`${valueAt(builderRecords.data, key)} IS ${bound(value)}`,
    ),
  );
}

const SORTS = new Map<string, SQLWrapper>([
  ['id', builderRecords.id],
  ['createdAt', builderRecords.created_at],
  ['updatedAt', builderRecords.updated_at],
]);
export function listRecords(appId: string, listing: Listing) {
  const way = listing.desc ? desc : asc;
  const { sort } = listing;
  const by = sort ? (SORTS.get(sort) ?? valueAt(builderRecords.data, sort)) : builderRecords.id;
  return db()
    .select(COLUMNS)
    .from(builderRecords)
    .leftJoin(users, eq(users.id, builderRecords.created_by))
    .where(filtered(appId, listing))
    .orderBy(way(by), way(builderRecords.id))
    .limit(listing.limit)
    .offset(listing.offset)
    .all()
    .map(toRecord);
}
const countWhere = (condition: SQL | undefined): number =>
  db().select({ n: count() }).from(builderRecords).where(condition).get()!.n;
export const countRecords = (appId: string, listing: Partial<Listing>): number =>
  countWhere(filtered(appId, listing));
export const countAll = (appId: string): number => countWhere(eq(builderRecords.app_id, appId));

/** What a module keeps, without a single value: “jobs : { title: string, step: string }” */
export function shapesOf(appId: string): string[] {
  const latest = db()
    .select({ id: max(builderRecords.id) })
    .from(builderRecords)
    .where(eq(builderRecords.app_id, appId))
    .groupBy(builderRecords.collection);
  const rows = db()
    .select({ collection: builderRecords.collection, data: builderRecords.data })
    .from(builderRecords)
    .where(inArray(builderRecords.id, latest))
    .orderBy(builderRecords.collection)
    .limit(20)
    .all();
  return rows.map(({ collection, data }) => {
    const fields = Object.entries(JSON.parse(data) as Data)
      .slice(0, 40)
      .map(
        ([key, value]) =>
          `${key}: ${Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value}`,
      );
    return `${collection}: { ${fields.join(', ')} }`;
  });
}

/* ---- In the client list (`clientFields`) ----------------------------------------------------------------------------------- */

/** What the module knows about a client, field by field */
export function clientValues(
  appId: string,
  fields: readonly AppClientField[],
  leadId: number,
): Record<string, string[]> {
  const rows = db()
    .select({ collection: builderRecords.collection, data: builderRecords.data })
    .from(builderRecords)
    .where(and(eq(builderRecords.lead_id, leadId), eq(builderRecords.app_id, appId)))
    .orderBy(builderRecords.id)
    .limit(50)
    .all();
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
const recordIs = (appId: string, collection: string, id: number) =>
  and(
    eq(builderRecords.app_id, appId),
    eq(builderRecords.collection, collection),
    eq(builderRecords.id, id),
  );
function linked(appId: string, collection: string, id: unknown): Data | null {
  if (typeof id !== 'number') return null;
  const row = db()
    .select({ data: builderRecords.data })
    .from(builderRecords)
    .where(recordIs(appId, collection, id))
    .get();
  return row ? (JSON.parse(row.data) as Data) : null;
}
/** 80 characters: what a saved list keeps */
const shownText = (value: unknown): string[] =>
  (typeof value === 'string' && value.trim()) || typeof value === 'number'
    ? [String(value).slice(0, 80)]
    : [];
/** All its values across the clients the person sees, for a filter */
export function fieldValues(
  appId: string,
  { collection, link, value }: Pick<AppClientField, 'collection' | 'link' | 'value'>,
): string[] {
  const target = alias(builderRecords, 'linked');
  const found = db()
    .selectDistinct({ value: valueAt((link ? target : builderRecords).data, value).as('value') })
    .from(builderRecords)
    .$dynamic();
  if (link)
    found.innerJoin(
      target,
      and(
        eq(target.app_id, builderRecords.app_id),
        eq(target.collection, link.collection),
        eq(target.id, valueAt(builderRecords.data, link.field)),
      ),
    );
  const rows = found
    .where(and(filtered(appId, { collection }), isNotNull(builderRecords.lead_id)))
    .limit(500)
    .all();
  return [...new Set(rows.flatMap((row) => shownText(row.value)))].sort((a, b) =>
    a.localeCompare(b),
  );
}

function rowOf(appId: string, collection: string, id: number): Row {
  const row = db()
    .select(COLUMNS)
    .from(builderRecords)
    .leftJoin(users, eq(users.id, builderRecords.created_by))
    .where(and(recordIs(appId, collection, id), visible()))
    .get();
  if (!row) throw new NotFoundError(`“${collection}” has no record no. ${id}.`);
  return row;
}
export const getRecord = (appId: string, collection: string, id: number) =>
  toRecord(rowOf(appId, collection, id));

export const saleOf = (appId: string, collection: string, id: number): number | null =>
  rowOf(appId, collection, id).sale_id;

/** The client apart, the rest as JSON. A sale stays in both: its column makes the data go with it. */
function split(
  data: Data,
  before?: Row,
): { leadId: number | null; saleId: number | null; text: string } {
  const { clientId, ...rest } = data;
  for (const key of OWN) delete rest[key];
  let leadId: number | null = null;
  if (clientId !== null && clientId !== undefined) {
    if (typeof clientId !== 'number' || !Number.isInteger(clientId) || clientId < 1)
      throw new BadRequestError('clientId must be a client’s number.');
    assertLeadAccess(clientId);
    leadId = clientId;
  }
  const saleId = Number.isInteger(rest.saleId) ? Number(rest.saleId) : null;
  if (saleId !== null && saleId !== before?.sale_id) getSale(saleId, salesScope());
  const text = JSON.stringify(rest);
  if (Buffer.byteLength(text) > LIMITS.recordBytes)
    throw new BadRequestError('This record is too large.');
  return { leadId, saleId, text };
}

export function createRecords(appId: string, collection: string, items: readonly Data[]) {
  if (countAll(appId) + items.length > LIMITS.records)
    throw new ConflictError(`A module keeps at most ${LIMITS.records} records.`);
  const now = nowIso();
  return transaction(() =>
    items.map((item) => {
      const { leadId, saleId, text } = split(item);
      const { id } = db()
        .insert(builderRecords)
        .values({
          app_id: appId,
          collection,
          lead_id: leadId,
          sale_id: saleId,
          data: text,
          created_by: currentUserId(),
          created_at: now,
          updated_at: now,
        })
        .returning({ id: builderRecords.id })
        .get();
      return getRecord(appId, collection, id);
    }),
  );
}

/** What is not given does not change; null erases the value. `since`: its updatedAt, as it was read. */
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
        'Someone has just changed this. Reload the page to start again from there.',
      );
    const { leadId, saleId, text } = split({ ...toRecord(row), ...changes }, row);
    db()
      .update(builderRecords)
      .set({ data: text, lead_id: leadId, sale_id: saleId, updated_at: nowIso() })
      .where(eq(builderRecords.id, id))
      .run();
    return getRecord(appId, collection, id);
  });
}
export function removeRecord(appId: string, collection: string, id: number): void {
  rowOf(appId, collection, id);
  db().delete(builderRecords).where(eq(builderRecords.id, id)).run();
}

/** What it keeps on a sale */
export const saleData = (appId: string, saleId: number): Data[] =>
  db()
    .select({ data: builderRecords.data })
    .from(builderRecords)
    .where(and(eq(builderRecords.sale_id, saleId), eq(builderRecords.app_id, appId)))
    .orderBy(builderRecords.id)
    .all()
    .map(({ data }) => JSON.parse(data) as Data);

/** All its data, to keep a copy */
export function exportRecords(appId: string): Record<string, unknown[]> {
  const rows = db()
    .select({ ...COLUMNS, collection: builderRecords.collection })
    .from(builderRecords)
    .leftJoin(users, eq(users.id, builderRecords.created_by))
    .where(eq(builderRecords.app_id, appId))
    .orderBy(builderRecords.id)
    .all();
  const all: Record<string, unknown[]> = {};
  for (const row of rows) (all[row.collection] ??= []).push(toRecord(row));
  return all;
}
