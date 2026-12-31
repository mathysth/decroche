/**
 * Clés d'API. Celle tapée dans l'application (chiffrée dans la base) passe avant celle du serveur (variable
 * d'environnement). Une clé enregistrée ne ressort jamais : on n'en montre que la fin.
 */
import type { DatabaseSync } from 'node:sqlite';

import { CORE_KEYS, type KeyState } from '../../../shared/keys.js';
import { config } from '../../config.js';
import { db, nowIso } from '../../db/index.js';
import { registeredModules } from '../../modules/registered.js';
import { currentUserId } from '../accounts/context.js';
import { decryptSecret, encryptSecret, parseEncryptionKey } from '../outbox/crypto.js';

interface Row {
  name: string;
  value_enc: string;
  hint: string;
}

const masterKey = (): Buffer => parseEncryptionKey(config.mailboxEncryptionKey);
/** Chiffre un secret qu'un module garde dans ses propres tables */
export const sealSecret = (plain: string): string => encryptSecret(plain, masterKey());
/** Null si la clé de chiffrement a changé : il faut le retaper */
export function openSecret(stored: string): string | null {
  try {
    return decryptSecret(stored, masterKey());
  } catch {
    return null;
  }
}
/** « …a1B2 » ; rien d'une clé trop courte pour en montrer un bout */
export const secretHint = (plain: string): string => (plain.length >= 16 ? plain.slice(-4) : '');

/** Une restauration ouvre une autre base : ce qui était lu de l'ancienne ne vaut plus */
const cache = new WeakMap<DatabaseSync, Map<string, { value: string; hint: string }>>();

function stored(): Map<string, { value: string; hint: string }> {
  const database = db();
  let keys = cache.get(database);
  if (!keys) {
    keys = new Map();
    for (const row of database.prepare('SELECT * FROM api_keys').all() as unknown as Row[]) {
      const value = openSecret(row.value_enc);
      if (value !== null) keys.set(row.name, { value, hint: row.hint });
      else console.error(`[decroche] ${row.name} : clé enregistrée illisible, à retaper.`);
    }
    cache.set(database, keys);
  }
  return keys;
}

const fromServer = (name: string): string | undefined => process.env[name]?.trim() || undefined;

/** La clé à utiliser maintenant ; relue à chaque appel, donc un changement compte tout de suite */
export const apiKey = (name: string): string | undefined =>
  stored().get(name)?.value ?? fromServer(name);

/** Celles qui se tapent dans l'application : du noyau, et des modules qui le demandent dans leur manifeste */
export function editableKeys(): string[] {
  const own = registeredModules().flatMap(({ manifest }) =>
    (manifest.env ?? []).filter(({ inApp }) => inApp).map(({ name }) => name),
  );
  return [...new Set([...CORE_KEYS, ...own])];
}

export const keyStates = (): KeyState[] =>
  editableKeys().map((name) => {
    const own = stored().get(name);
    return own
      ? { name, from: 'app', hint: own.hint }
      : { name, from: fromServer(name) ? 'server' : null, hint: '' };
  });

export function saveApiKey(name: string, value: string): void {
  db()
    .prepare(
      `INSERT INTO api_keys (name, value_enc, hint, updated_at, user_id) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (name) DO UPDATE SET value_enc = excluded.value_enc, hint = excluded.hint,
         updated_at = excluded.updated_at, user_id = excluded.user_id`,
    )
    .run(name, sealSecret(value), secretHint(value), nowIso(), currentUserId());
  cache.delete(db());
}

export function deleteApiKey(name: string): void {
  db().prepare('DELETE FROM api_keys WHERE name = ?').run(name);
  cache.delete(db());
}
