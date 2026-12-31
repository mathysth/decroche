/** Sources ajoutées depuis Réglages → Sources : table find_own_sources. Une source supprimée ne garde que son nom. */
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

/** AUTOINCREMENT : un numéro ne ressert pas, les clients déjà trouvés gardent le bon nom */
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

/** Relues à chaque fusion : gardées en mémoire tant que la base ne change pas */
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
  if (!source) throw new NotFoundError('Source introuvable');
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
/** Noms de toutes, supprimées comprises, pour les clients qu'elles ont trouvés */
export const ownNames = (): Record<string, string> =>
  Object.fromEntries(all().map(({ id, name }) => [id, name]));

/**
 * La clé à utiliser pour une demande. Celle qui est gardée ne part que vers le site pour lequel elle a été donnée :
 * changer l'adresse demande de la retaper, sinon un essai suffirait à l'envoyer ailleurs.
 */
export function keyFor(
  config: Pick<OwnSourceConfig, 'url' | 'auth'>,
  typed: string | null | undefined,
  id: string | undefined,
): string | null {
  if (config.auth.place === 'none') return null;
  if (typed) return checkKey(typed);
  const before = id ? find(id) : null;
  if (typed === null || !before?.hasKey) throw new BadRequestError('Il manque la clé.');
  if (before.key === null)
    throw new BadRequestError('La clé gardée n’est plus lisible : retape-la.');
  if (requestOrigin(before.config.url) !== requestOrigin(config.url))
    throw new BadRequestError(
      'Le site a changé : retape ta clé, elle ne part que là où tu l’écris.',
    );
  return before.key;
}

export function saveOwn(input: OwnSourceInput, id?: string): OwnSource {
  checkRequest(input.config);
  if (!input.config.mapping.name)
    throw new BadRequestError('Choisis où lire le nom : sans lui, rien n’est gardé.');
  const same = (one: Kept) => one.name.toLowerCase() === input.name.toLowerCase() && one.id !== id;
  if (live().some(same)) throw new BadRequestError('Une source porte déjà ce nom.');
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
      throw new BadRequestError(`${MAX_SOURCES} sources au plus : supprimes-en une.`);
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

/** Son nom reste, pour dire d'où viennent les clients déjà trouvés ; son adresse, sa clé et ses réponses partent */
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
  availability: () => (source.keyLost ? unavailable('Il faut retaper sa clé') : OK),
  cacheParams: (query) => ownCacheParams(source.config, source.revision, query),
  fetch: (query) => fetchOwn(source, query),
});
registerSourceProvider(() => live().map(definitionOf));
provideRemovedNames((id) => ownNames()[id] ?? null);
