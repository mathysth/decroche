/** The tables described for Drizzle are those of a real database: same columns, same types, same keys. */
import { getColumns, is } from 'drizzle-orm';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import { beforeAll, describe, expect, it } from 'vitest';

import * as assistant from '../modules/assistant/server/schema.js';
import * as builder from '../modules/builder/server/schema.js';
import * as find from '../modules/find/server/schema.js';
import { db } from '../server/db/index.js';
import * as core from '../server/db/schema/index.js';
import { loadModules } from '../server/modules/load.js';

interface ColumnInfo {
  name: string;
  type: string;
  notnull: number;
  pk: number;
}

const tables = Object.values({ ...core, ...assistant, ...builder, ...find })
  .filter((value): value is SQLiteTable => is(value, SQLiteTable))
  .map((table) => ({ table, name: getTableConfig(table).name }));

const columnsOf = (query: string, name: string): string =>
  (db().$client.prepare(`PRAGMA ${query}(${name})`).all() as unknown as { name: string }[])
    .map((column) => column.name)
    .join();

/** Columns that cannot hold the same values twice, apart from the primary key */
const uniqueIn = (name: string): string[] =>
  (
    db().$client.prepare(`PRAGMA index_list(${name})`).all() as unknown as {
      name: string;
      unique: number;
      origin: string;
    }[]
  )
    .filter((index) => index.unique === 1 && index.origin !== 'pk')
    .map((index) => columnsOf('index_info', index.name))
    .sort();

describe('Tables described for Drizzle', () => {
  beforeAll(() => loadModules());

  it.each(tables)('$name matches the database', ({ table, name }) => {
    const { primaryKeys } = getTableConfig(table);
    const grouped = new Set(primaryKeys.flatMap((key) => key.columns.map((column) => column.name)));
    const described = Object.entries(getColumns(table)).map(([key, column]) => ({
      key,
      name: column.name,
      type: column.getSQLType().toUpperCase(),
      required: column.notNull || column.primary || grouped.has(column.name),
      primary: column.primary || grouped.has(column.name),
    }));
    const real = (
      db().$client.prepare(`PRAGMA table_info(${name})`).all() as unknown as ColumnInfo[]
    ).map((column) => ({
      key: column.name,
      name: column.name,
      type: column.type,
      required: column.notnull === 1 || column.pk > 0,
      primary: column.pk > 0,
    }));
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    expect(described.sort(byName)).toEqual(real.sort(byName));

    // Without them, a migration that copies the table would lose them, and `onConflict…` would fail
    const { uniqueConstraints, indexes } = getTableConfig(table);
    const unique = [
      ...uniqueConstraints.map((one) => one.columns),
      ...indexes.filter((one) => one.config.unique).map((one) => one.config.columns),
    ].map((columns) => columns.map((column) => ('name' in column ? column.name : '')).join());
    expect(unique.sort()).toEqual(uniqueIn(name));
  });
});
