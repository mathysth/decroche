/** Sources added from Settings → Sources: find_own_sources table. A deleted source only keeps its name. */
import type { DatabaseSync } from 'node:sqlite';

import {
  BadRequestError,
  db,
  NotFoundError,
  nowIso,
  openSecret,
  sealSecret,
  secretHint,
  transaction,
} from '../../../../../sdk/server.js';
import type { OwnSource, OwnSourceConfig, OwnSourceInput } from '../../../shared/own-sources.js';
import {
  OK,
  OWN_RANK,
  provideRemovedNames,
  registerSourceProvider,
  type SourceDefinition,
  unavailable,
} from '../registry.js';
import { fetchOwn, ownCacheParams } from './fetch.js';
import { checkKey, checkRequest, requestOrigin } from './request.js';

/** AUTOINCREMENT: a number is never reused, already found clients keep the right name */
export const OWN_SOURCES_TABLE = `
  CREATE TABLE find_own_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    config_json TEXT NOT NULL,
    key_enc TEXT,
    key_hint TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
`;
const MAX_SOURCES = 30;

interface Row {
  id: number;
  name: string;
  config_json: string;
  key_enc: string | null;
  key_hint: string;
  updated_at: string;
  deleted_at: string | null;
}
interface Kept extends OwnSource {
  key: string | null;
  revision: string;
  deleted: boolean;
}

const idOf = (row: number): string => `own-${row}`;
const rowOf = (id: string): number => Number(/^own-(\d{1,15})$/.exec(id)?.[1] ?? 0);

/** Reread on every merge: kept in memory as long as the database does not change */
const cache = new WeakMap<DatabaseSync, Kept[]>();
function all(): Kept[] {
  const database = db();
  let sources = cache.get(database);
  if (!sources) {
    const rows = database
      .prepare('SELECT * FROM find_own_sources ORDER BY id')
      .all() as unknown as Row[];
    sources = rows.map((row) => {
      const key = row.key_enc ? openSecret(row.key_enc) : null;
      return {
        id: idOf(row.id),
        name: row.name,
        config: JSON.parse(row.config_json) as OwnSourceConfig,
        hasKey: row.key_enc !== null,
        keyHint: row.key_hint,
        keyLost: row.key_enc !== null && key === null,
        key,
        revision: row.updated_at,
        deleted: row.deleted_at !== null,
      };
    });
    cache.set(database, sources);
  }
  return sources;
}
const live = () => all().filter(({ deleted }) => !deleted);

function find(id: string): Kept {
  const source = live().find((one) => one.id === id);
  if (!source) throw new NotFoundError('Source not found');
  return source;
}
const shown = ({ id, name, config, hasKey, keyHint, keyLost }: Kept): OwnSource => ({
  id,
  name,
  config,
  hasKey,
  keyHint,
  keyLost,
});
export const listOwn = (): OwnSource[] => live().map(shown);
export const getOwn = (id: string): OwnSource => shown(find(id));
/** Names of all of them, deleted included, for the clients they found */
export const ownNames = (): Record<string, string> =>
  Object.fromEntries(all().map(({ id, name }) => [id, name]));

/**
 * The key to use for a request. The saved one only goes to the site it was given for: changing the address requires
 * typing it again, otherwise a single test would be enough to send it elsewhere.
 */
export function keyFor(
  config: Pick<OwnSourceConfig, 'url' | 'auth'>,
  typed: string | null | undefined,
  id: string | undefined,
): string | null {
  if (config.auth.place === 'none') return null;
  if (typed) return checkKey(typed);
  const before = id ? find(id) : null;
  if (typed === null || !before?.hasKey) throw new BadRequestError('The key is missing.');
  if (before.key === null)
    throw new BadRequestError('The stored key can’t be read any more: type it again.');
  if (requestOrigin(before.config.url) !== requestOrigin(config.url))
    throw new BadRequestError(
      'The site has changed: type your key again, it only goes where you write it.',
    );
  return before.key;
}

export function saveOwn(input: OwnSourceInput, id?: string): OwnSource {
  checkRequest(input.config);
  if (!input.config.mapping.name)
    throw new BadRequestError('Choose where to read the name: without it, nothing is kept.');
  const same = (one: Kept) => one.name.toLowerCase() === input.name.toLowerCase() && one.id !== id;
  if (live().some(same)) throw new BadRequestError('A source already has this name.');
  const key = keyFor(input.config, input.key, id);
  const sealed = key ? sealSecret(key) : null;
  const hint = key ? secretHint(key) : '';
  const config = JSON.stringify(input.config);
  const now = nowIso();
  let row = id ? rowOf(find(id).id) : 0;
  if (row)
    db()
      .prepare(
        'UPDATE find_own_sources SET name = ?, config_json = ?, key_enc = ?, key_hint = ?, updated_at = ? WHERE id = ?',
      )
      .run(input.name, config, sealed, hint, now, row);
  else {
    if (live().length >= MAX_SOURCES)
      throw new BadRequestError(`${MAX_SOURCES} sources at most: delete one.`);
    row = Number(
      db()
        .prepare(
          'INSERT INTO find_own_sources (name, config_json, key_enc, key_hint, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(input.name, config, sealed, hint, now, now).lastInsertRowid,
    );
  }
  cache.delete(db());
  return getOwn(idOf(row));
}

/** Its name stays, to say where already found clients come from; its address, key and responses go */
export function deleteOwn(id: string): void {
  const row = rowOf(find(id).id);
  transaction(() => {
    db()
      .prepare(
        "UPDATE find_own_sources SET config_json = '{}', key_enc = NULL, key_hint = '', deleted_at = ? WHERE id = ?",
      )
      .run(nowIso(), row);
    db().prepare('DELETE FROM source_queries WHERE source = ?').run(id);
    db().prepare('DELETE FROM source_records WHERE source = ?').run(id);
  });
  cache.delete(db());
}

const definitionOf = (source: Kept): SourceDefinition => ({
  id: source.id,
  name: source.name,
  type: 'api',
  enabledByDefault: true,
  rank: OWN_RANK,
  availability: () => (source.keyLost ? unavailable('Its key has to be typed again') : OK),
  cacheParams: (query) => ownCacheParams(source.config, source.revision, query),
  fetch: (query) => fetchOwn(source, query),
});
registerSourceProvider(() => live().map(definitionOf));
provideRemovedNames((id) => ownNames()[id] ?? null);
