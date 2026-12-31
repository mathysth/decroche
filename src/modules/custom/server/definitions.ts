/** Les modules faits dans l'interface, gardés en base : les lire, les créer, les changer sans rien perdre */
import {
  BadRequestError,
  ConflictError,
  currentUserId,
  db,
  NotFoundError,
  nowIso,
  transaction,
} from '../../../sdk/server.js';

import {
  activeFields,
  colorAt,
  LIMITS,
  mergeDefinition,
  newId,
  typesFor,
  type Choice,
  type Conversion,
  type CustomModule,
  type Definition,
  type OwnedModule,
} from '../shared/definition.js';
import { isSearched } from '../shared/entries.js';
import { choiceNamed, convertValue, type Stored, type Words } from '../shared/values.js';
import { searchText } from './search-text.js';

interface Row {
  id: string;
  definition: string;
  enabled: number;
  updated_at: string;
  entries: number;
}
/** `created_at` puis `rowid` : l'ordre où on les a faits */
const rows = (where = '1', ...values: string[]) =>
  db()
    .prepare(
      `SELECT id, definition, enabled, updated_at,
         (SELECT COUNT(*) FROM custom_entries e WHERE e.module_id = m.id AND e.deleted_at IS NULL) AS entries
       FROM custom_modules m WHERE ${where} ORDER BY created_at, rowid`,
    )
    .all(...values) as unknown as Row[];
const toOwned = ({ id, definition, enabled, updated_at, entries }: Row): OwnedModule => ({
  id,
  ...(JSON.parse(definition) as Definition),
  enabled: enabled === 1,
  entries,
  updatedAt: updated_at,
});

export const listModules = (): OwnedModule[] => rows().map(toOwned);
export function getOwned(id: string): OwnedModule {
  const [row] = rows('id = ?', id);
  if (!row) throw new NotFoundError('Module introuvable');
  return toOwned(row);
}

/** Ce que l'équipe utilise : allumés, sans les champs retirés */
export const usableModules = (): CustomModule[] =>
  (
    db()
      .prepare(
        'SELECT id, definition FROM custom_modules WHERE enabled = 1 ORDER BY created_at, rowid',
      )
      .all() as { id: string; definition: string }[]
  ).map(({ id, definition }) => ({ id, ...(JSON.parse(definition) as Definition) }));
/** Éteint, il n'existe plus que pour l'administrateur qui le range */
export function usableModule(id: string): CustomModule {
  const found = usableModules().find((module) => module.id === id);
  if (!found) throw new NotFoundError('Ce module est éteint.');
  return found;
}

export function createModule(definition: Definition): OwnedModule {
  const { n } = db().prepare('SELECT COUNT(*) AS n FROM custom_modules').get() as { n: number };
  if (n >= LIMITS.modules)
    throw new BadRequestError(
      `${LIMITS.modules} modules au plus : supprime ceux qui ne servent plus.`,
    );
  const id = newId('own-');
  db()
    .prepare(
      `INSERT INTO custom_modules (id, definition, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(id, JSON.stringify(definition), currentUserId(), nowIso(), nowIso());
  return getOwned(id);
}

export function setModuleOn(id: string, enabled: boolean): void {
  const { changes } = db()
    .prepare('UPDATE custom_modules SET enabled = ? WHERE id = ?')
    .run(Number(enabled), id);
  if (!changes) throw new NotFoundError('Module introuvable');
}

export function deleteModule(id: string): void {
  const { changes } = db().prepare('DELETE FROM custom_modules WHERE id = ?').run(id);
  if (!changes) throw new NotFoundError('Module introuvable');
}

/** `seen` : ce que la personne avait sous les yeux en commençant */
export function updateModule(
  id: string,
  next: Definition,
  seen: string,
  words: Words,
): OwnedModule {
  return transaction(() => {
    const before = getOwned(id);
    if (before.updatedAt !== seen)
      throw new ConflictError(
        'Quelqu’un d’autre vient de changer ce module. Recharge la page pour repartir de sa version.',
      );
    const { definition, conversions } = mergeDefinition(before, next);
    if (definition.fields.length > LIMITS.keptFields)
      throw new BadRequestError(
        'Trop de champs retirés : remets-en un au lieu d’en créer un autre.',
      );
    const converted = conversions.reduce(
      (now, conversion) => convertField(before, now, conversion, words),
      definition,
    );
    db()
      .prepare('UPDATE custom_modules SET definition = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(converted), nextStamp(before.updatedAt), id);
    if (searchedIn(before) !== searchedIn(converted)) rebuildSearch(id, converted);
    return getOwned(id);
  });
}
const searchedIn = (definition: Definition): string =>
  activeFields(definition)
    .filter(isSearched)
    .map(({ id, type }) => `${id}:${type}`)
    .sort()
    .join();
/** Un champ retiré ne fait plus trouver personne ; remis, il compte à nouveau */
function rebuildSearch(id: string, definition: Definition): void {
  const write = db().prepare('UPDATE custom_entries SET search = ? WHERE id = ?');
  const entries = db()
    .prepare('SELECT id, title, data FROM custom_entries WHERE module_id = ?')
    .all(id) as { id: number; title: string; data: string }[];
  for (const { id: entry, title, data } of entries)
    write.run(searchText(definition, title, JSON.parse(data) as Record<string, Stored>), entry);
}
/** Deux enregistrements dans la même milliseconde ne portent pas la même marque */
const nextStamp = (before: string): string => {
  const now = nowIso();
  return now > before ? now : new Date(Date.parse(before) + 1).toISOString();
};

/** Toutes ses valeurs passent dans le nouveau type, ou aucune */
function convertField(
  before: OwnedModule,
  definition: Definition,
  { id, from }: Conversion,
  words: Words,
): Definition {
  const old = before.fields.find((field) => field.id === id)!;
  const field = { ...definition.fields.find((one) => one.id === id)! };
  if (!typesFor({ id, type: from }).includes(field.type))
    throw new BadRequestError(`« ${old.label} » ne peut pas changer de type.`);
  const filled = db()
    .prepare(
      `SELECT id, data FROM custom_entries
       WHERE module_id = ? AND json_extract(data, '$.' || ?) IS NOT NULL`,
    )
    .all(before.id, id) as { id: number; data: string }[];
  const values = filled.map((entry) => JSON.parse(entry.data) as Record<string, Stored>);
  if (field.type === 'choice') field.choices = choicesFrom(field.choices ?? [], values, id);

  let refused = 0;
  const write = db().prepare('UPDATE custom_entries SET data = ? WHERE id = ?');
  filled.forEach((entry, index) => {
    const data = values[index]!;
    const checked = convertValue(old, field, data[id]!, words);
    if (!checked.ok || checked.value === null) {
      refused += 1;
      return;
    }
    data[id] = checked.value;
    write.run(JSON.stringify(data), entry.id);
  });
  if (refused)
    throw new ConflictError(
      refused === 1
        ? `« ${old.label} » garde son type : une valeur déjà écrite n’y rentrerait pas.`
        : `« ${old.label} » garde son type : ${refused} valeurs déjà écrites n’y rentreraient pas.`,
    );
  return {
    ...definition,
    fields: definition.fields.map((one) => (one.id === id ? field : one)),
  };
}

/** Un texte devient un choix : chaque réponse déjà écrite est proposée */
function choicesFrom(
  choices: readonly Choice[],
  values: readonly Record<string, Stored>[],
  id: string,
): Choice[] {
  const all = [...choices];
  for (const value of values) {
    const label = String(value[id]);
    if (choiceNamed(all, label)) continue;
    if (label.length > LIMITS.name || all.length >= LIMITS.choices)
      throw new ConflictError(
        `Trop de réponses différentes pour en faire un choix : ${LIMITS.choices} au plus, et courtes.`,
      );
    all.push({ id: newId('c'), label, color: colorAt(all.length) });
  }
  return all;
}
