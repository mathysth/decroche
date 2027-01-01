/** Client types written in Settings → Sources: table find_business_types, given to the core through `businessTypes` */
import type { DatabaseSync } from 'node:sqlite';

import {
  BadRequestError,
  db,
  type LeadKind,
  leadKinds,
  NotFoundError,
  nowIso,
  OWN_KIND_PREFIX,
  type PlaceKindInfo,
  simplifyText,
} from '../../../../sdk/server.js';
import type { BusinessType, BusinessTypeInput } from '../../shared/business-types.js';

export const BUSINESS_TYPES_TABLE = `
  CREATE TABLE find_business_types (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    plural TEXT NOT NULL,
    terms_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
`;
const MAX_TYPES = 50;

interface Row {
  id: string;
  label: string;
  plural: string;
  terms_json: string;
}

/** Read every time a type name is displayed: kept in memory as long as the database does not change */
const cache = new WeakMap<DatabaseSync, BusinessType[]>();

export function listBusinessTypes(): BusinessType[] {
  const database = db();
  let types = cache.get(database);
  if (!types) {
    const rows = database
      .prepare('SELECT * FROM find_business_types WHERE deleted_at IS NULL ORDER BY created_at, id')
      .all() as unknown as Row[];
    types = rows.map(({ id, label, plural, terms_json }) => ({
      ...(JSON.parse(terms_json) as Omit<BusinessType, 'id' | 'label' | 'plural'>),
      id,
      label,
      plural,
    }));
    cache.set(database, types);
  }
  return types;
}

/** A short address drawn from the name; a deleted type keeps its own, its clients still carry it */
function freeId(label: string): string {
  const base = `${OWN_KIND_PREFIX}${simplifyText(label).replace(/ /g, '-').slice(0, 30) || 'type'}`;
  const taken = db().prepare('SELECT 1 FROM find_business_types WHERE id = ?');
  let id = base;
  for (let n = 2; taken.get(id); n += 1) id = `${base}-${n}`;
  return id;
}

export function saveBusinessType(input: BusinessTypeInput, id?: string): BusinessType {
  const types = listBusinessTypes();
  if (id && !types.some((type) => type.id === id)) throw new NotFoundError('Type introuvable');
  const name = simplifyText(input.plural);
  if (leadKinds().some((kind) => kind.id !== id && simplifyText(kind.plural) === name))
    throw new BadRequestError('Ce type existe déjà.');
  if (!id && types.length >= MAX_TYPES)
    throw new BadRequestError(`${MAX_TYPES} types au plus : supprimes-en un.`);
  const { label, plural, ...terms } = input;
  const kept = id ?? freeId(label);
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO find_business_types (id, label, plural, terms_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET label = excluded.label, plural = excluded.plural,
         terms_json = excluded.terms_json, updated_at = excluded.updated_at`,
    )
    .run(kept, label, plural, JSON.stringify(terms), now, now);
  cache.delete(db());
  return { ...input, id: kept };
}

export function deleteBusinessType(id: string): void {
  const { changes } = db()
    .prepare('UPDATE find_business_types SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL')
    .run(nowIso(), id);
  if (!changes) throw new NotFoundError('Type introuvable');
  cache.delete(db());
}

/** What the core does with it: a client type, and where to look for it. Pure, tested in store.spec.ts. */
export function asKind(type: BusinessType): { kind: LeadKind; target: PlaceKindInfo } {
  const { id, label, plural, words, osm, naf, overture, google } = type;
  const said = [...new Set([label, plural].map(simplifyText).filter(Boolean))].join('|');
  return {
    kind: {
      id,
      label,
      plural,
      about: [label, ...words].join(', '),
      own: true,
      ...(said ? { words: { fr: said, en: said } } : {}),
    },
    target: {
      id,
      label: plural,
      hint: words.join(', '),
      entityType: id,
      naf: naf.map((code) => ({ code, label: '', keywords: [] })),
      osm,
      overture,
      foursquare: [],
      words,
      google,
      enabledByDefault: true,
    },
  };
}
export const businessTypes = () => listBusinessTypes().map(asKind);
