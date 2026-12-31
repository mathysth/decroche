/**
 * DuckDB en mémoire, ouvert à la première utilisation, pour lire les fichiers GeoParquet d'Overture Maps et de
 * Foursquare OS Places directement sur le web (extension httpfs, lectures partielles par plages HTTP : seuls les groupes
 * de lignes de la zone sont téléchargés). Les extensions sont rangées dans DATA_DIR/duckdb-extensions.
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

/** Vrai si DuckDB et httpfs sont utilisables (sinon la raison) */
export async function duckdbAvailable(): Promise<{ ok: boolean; reason: string | null }> {
  try {
    await duckdb();
    return { ok: true, reason: null };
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
 * Exécute une requête et rend ses lignes en JSON (nombres, chaînes, listes). Interrompue au-delà de timeoutMs. setup :
 * instructions jouées avant sur la même connexion (secret Hugging Face…), jamais journalisées.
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

/** Littéral SQL sûr pour une chaîne (guillemets doublés) */
export const sqlString = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** Nombre fini en littéral SQL (lève une erreur sinon) */
export function sqlNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error('Nombre invalide');
  return String(value);
}
