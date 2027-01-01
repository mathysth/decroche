/**
 * In-memory DuckDB, opened on first use, to read the Overture Maps and Foursquare OS Places GeoParquet files directly
 * over the web (httpfs extension, partial reads through HTTP ranges: only the area's row groups are downloaded).
 * Extensions are stored in DATA_DIR/duckdb-extensions.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';

import { dataDir } from '../../../../sdk/server.js';

let instance: Promise<DuckDBInstance> | null = null;
let loadError: string | null = null;

async function open(): Promise<DuckDBInstance> {
  const { DuckDBInstance } = await import('@duckdb/node-api');
  const extensions = join(dataDir(), 'duckdb-extensions');
  mkdirSync(extensions, { recursive: true });
  const db = await DuckDBInstance.create(':memory:', {
    extension_directory: extensions,
    threads: '4',
    memory_limit: '1GB',
  });
  const connection = await db.connect();
  try {
    await connection.run('INSTALL httpfs; LOAD httpfs;');
  } finally {
    connection.closeSync();
  }
  return db;
}

/** True if DuckDB and httpfs are usable (otherwise the reason) */
export async function duckdbAvailable(): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    await duckdb();
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: loadError ?? (error instanceof Error ? error.message : String(error)),
    };
  }
}

function duckdb(): Promise<DuckDBInstance> {
  if (!instance) {
    instance = open().catch((error: unknown) => {
      loadError = `DuckDB indisponible : ${error instanceof Error ? error.message : String(error)}`;
      instance = null;
      throw new Error(loadError);
    });
  }
  return instance;
}

export class DuckdbTimeout extends Error {}

/**
 * Runs a query and returns its rows as JSON (numbers, strings, lists). Interrupted beyond timeoutMs. setup: statements
 * run beforehand on the same connection (Hugging Face secret…), never logged.
 */
export async function duckdbRows(
  sql: string,
  options: { timeoutMs: number; setup?: string[] },
): Promise<Record<string, unknown>[]> {
  const db = await duckdb();
  const connection: DuckDBConnection = await db.connect();
  let timer: NodeJS.Timeout | null = null;
  try {
    for (const statement of options.setup ?? []) await connection.run(statement);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        connection.interrupt();
        reject(
          new DuckdbTimeout(`Requête interrompue après ${Math.round(options.timeoutMs / 1000)} s`),
        );
      }, options.timeoutMs);
    });
    const reader = await Promise.race([connection.runAndReadAll(sql), timeout]);
    return reader.getRowObjectsJson() as Record<string, unknown>[];
  } finally {
    if (timer) clearTimeout(timer);
    connection.closeSync();
  }
}

/** Safe SQL literal for a string (quotes doubled) */
export const sqlString = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** Finite number as a SQL literal (throws otherwise) */
export function sqlNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('Nombre invalide');
  return String(value);
}
