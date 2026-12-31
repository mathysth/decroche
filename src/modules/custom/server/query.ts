/**
 * Qui voit quoi, et la liste demandée, en SQL. Les morceaux sont écrits ici ; un identifiant de champ, une valeur ou un
 * mot cherché n'y entre que comme paramètre.
 */
import type { SQLInputValue } from 'node:sqlite';

import type { CustomField, CustomModule } from '../shared/definition.js';
import { TITLE } from '../shared/definition.js';
import { ME, NONE, type Filter } from '../shared/entries.js';
import { searchable } from './search-text.js';

export interface Sql {
  text: string;
  params: SQLInputValue[];
}
const sql = (text: string, ...params: SQLInputValue[]): Sql => ({ text, params });
export const all = (parts: readonly Sql[]): Sql => ({
  text: parts.map(({ text }) => `(${text})`).join(' AND ') || '1',
  params: parts.flatMap(({ params }) => params),
});

/**
 * `scope` : compte dont on ne voit que les clients ; null pour un administrateur. Une entrée liée au client de quelqu'un
 * d'autre n'existe pas pour lui, même supprimé ou effacé, même par un champ retiré : son nom seul dirait qui c'est.
 */
export function visibleTo(module: Pick<CustomModule, 'access'>, scope: number | null): Sql {
  if (scope === null) return sql('1');
  const others = sql(
    `NOT EXISTS (SELECT 1 FROM custom_links l LEFT JOIN leads c ON c.id = l.lead_id
       WHERE l.entry_id = e.id AND l.user_id IS NULL AND c.assigned_user_id IS NOT ?)`,
    scope,
  );
  if (module.access === 'team') return others;
  return all([
    others,
    sql(
      `e.created_by = ? OR EXISTS (SELECT 1 FROM custom_links l WHERE l.entry_id = e.id AND l.user_id = ?)`,
      scope,
      scope,
    ),
  ]);
}

/** Les entrées d'un module que ce compte voit */
export const reachable = (module: CustomModule, scope: number | null): Sql =>
  all([sql('e.module_id = ? AND e.deleted_at IS NULL', module.id), visibleTo(module, scope)]);

const value = (field: CustomField): Sql =>
  field.id === TITLE ? sql('e.title') : sql(`json_extract(e.data, '$.' || ?)`, field.id);

/** Chaque mot, dans le nom, les textes ou le nom d'un client. Ce client est visible : l'entrée l'est. */
export function matching(words: string): Sql {
  const each = searchable(words).split(' ').filter(Boolean).slice(0, 8);
  return all(
    each.map((word) => {
      const like = `%${word.replace(/[\\%_]/g, '\\$&')}%`;
      return sql(
        `e.search LIKE ? ESCAPE '\\' OR EXISTS (
           SELECT 1 FROM custom_links l JOIN live_leads c ON c.id = l.lead_id
           WHERE l.entry_id = e.id AND simplify(c.name) LIKE ? ESCAPE '\\')`,
        like,
        like,
      );
    }),
  );
}

export function filtered(filter: Filter, me: number | null): Sql {
  const { field } = filter;
  if (filter.kind === 'between') {
    const bound = (text: string) => (field.type === 'date' ? text : Number(text));
    const own = value(field);
    return all([
      ...(filter.from ? [sql(`${own.text} >= ?`, ...own.params, bound(filter.from))] : []),
      ...(filter.to ? [sql(`${own.text} <= ?`, ...own.params, bound(filter.to))] : []),
    ]);
  }
  const wanted = filter.values.filter((one) => one !== NONE);
  const none = wanted.length < filter.values.length;
  const either: Sql[] = [];
  if (field.type === 'client' || field.type === 'person') {
    // La colonne vient de cette ligne, jamais de la demande
    const column = field.type === 'client' ? 'lead_id' : 'user_id';
    const ids = wanted.map((one) => (one === ME ? me : Number(one)));
    if (ids.length)
      either.push(
        sql(
          `EXISTS (SELECT 1 FROM custom_links l WHERE l.entry_id = e.id AND l.field_id = ?
             AND l.${column} IN (SELECT value FROM json_each(?)))`,
          field.id,
          JSON.stringify(ids),
        ),
      );
    if (none)
      either.push(
        sql(
          `NOT EXISTS (SELECT 1 FROM custom_links l ${field.type === 'client' ? 'JOIN live_leads c ON c.id = l.lead_id' : ''}
             WHERE l.entry_id = e.id AND l.field_id = ?)`,
          field.id,
        ),
      );
  } else if (field.type === 'boolean') {
    // Une case jamais touchée vaut non
    if (wanted.includes('yes')) either.push(sql(`${value(field).text} = 1`, field.id));
    if (wanted.includes('no') || none)
      either.push(sql(`COALESCE(${value(field).text}, 0) = 0`, field.id));
  } else {
    if (wanted.length)
      either.push(
        sql(
          `${value(field).text} IN (SELECT value FROM json_each(?))`,
          field.id,
          JSON.stringify(wanted),
        ),
      );
    if (none) either.push(sql(`${value(field).text} IS NULL`, field.id));
  }
  return {
    text: either.map(({ text }) => `(${text})`).join(' OR ') || '1',
    params: either.flatMap(({ params }) => params),
  };
}

/** Ce qui range la liste. Un choix suit l'ordre de ses réponses, un client et une personne leur nom. */
export function orderBy(field: CustomField | undefined, sort: string): Sql {
  if (!field) return sql(sort === 'updated' ? 'e.updated_at' : 'e.id');
  if (field.type === 'client')
    return sql(
      `(SELECT COALESCE(c.name, c.website, c.email) FROM custom_links l JOIN live_leads c ON c.id = l.lead_id
        WHERE l.entry_id = e.id AND l.field_id = ?)`,
      field.id,
    );
  if (field.type === 'person')
    return sql(
      `(SELECT u.name FROM custom_links l JOIN users u ON u.id = l.user_id
        WHERE l.entry_id = e.id AND l.field_id = ?)`,
      field.id,
    );
  if (field.type === 'choice')
    return sql(
      `json_extract(?, '$.' || json_extract(e.data, '$.' || ?))`,
      JSON.stringify(Object.fromEntries((field.choices ?? []).map(({ id }, at) => [id, at]))),
      field.id,
    );
  return value(field);
}
