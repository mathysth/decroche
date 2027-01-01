/** Client types written in Settings → Sources: table find_business_types, given to the core through `businessTypes` */
import { and, eq, isNull } from 'drizzle-orm';

import { excludedExcept } from '../../../../sdk/database.js';
import {
  BadRequestError,
  type Database,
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
import { findBusinessTypes } from '../schema.js';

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

/** Read every time a type name is displayed: kept in memory as long as the database does not change */
const cache = new WeakMap<Database, BusinessType[]>();

export function listBusinessTypes(): BusinessType[] {
  const database = db();
  let types = cache.get(database);
  if (!types) {
    const rows = database
      .select()
      .from(findBusinessTypes)
      .where(isNull(findBusinessTypes.deleted_at))
      .orderBy(findBusinessTypes.created_at, findBusinessTypes.id)
      .all();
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
  const taken = (wanted: string) =>
    db()
      .select({ id: findBusinessTypes.id })
      .from(findBusinessTypes)
      .where(eq(findBusinessTypes.id, wanted))
      .get();
  let id = base;
  for (let n = 2; taken(id); n += 1) id = `${base}-${n}`;
  return id;
}

export function saveBusinessType(input: BusinessTypeInput, id?: string): BusinessType {
  const types = listBusinessTypes();
  if (id && !types.some((type) => type.id === id)) throw new NotFoundError('Type not found');
  const name = simplifyText(input.plural);
  if (leadKinds().some((kind) => kind.id !== id && simplifyText(kind.plural) === name))
    throw new BadRequestError('This type already exists.');
  if (!id && types.length >= MAX_TYPES)
    throw new BadRequestError(`${MAX_TYPES} types at most: delete one.`);
  const { label, plural, ...terms } = input;
  const kept = id ?? freeId(label);
  const now = nowIso();
  db()
    .insert(findBusinessTypes)
    .values({
      id: kept,
      label,
      plural,
      terms_json: JSON.stringify(terms),
      created_at: now,
      updated_at: now,
    })
    .onConflictDoUpdate({
      target: findBusinessTypes.id,
      set: excludedExcept(findBusinessTypes, 'id', 'created_at', 'deleted_at'),
    })
    .run();
  cache.delete(db());
  return { ...input, id: kept };
}

export function deleteBusinessType(id: string): void {
  const { changes } = db()
    .update(findBusinessTypes)
    .set({ deleted_at: nowIso() })
    .where(and(eq(findBusinessTypes.id, id), isNull(findBusinessTypes.deleted_at)))
    .run();
  if (!changes) throw new NotFoundError('Type not found');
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
