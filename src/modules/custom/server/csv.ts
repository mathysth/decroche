/** Les entrées en CSV : l'export se relit tel quel par l'import */
import {
  BadRequestError,
  db,
  parseCsv,
  salesScope,
  toCsv,
  transaction,
} from '../../../sdk/server.js';

import {
  activeFields,
  LIMITS,
  TITLE,
  type CustomField,
  type CustomModule,
} from '../shared/definition.js';
import type { ImportReport, Wanted } from '../shared/entries.js';
import { readText, sameName, textOf, WRONG, type Words } from '../shared/values.js';
import { assertRoom, checkChanges, insertEntry, listEntries } from './entries.js';

export function exportCsv(module: CustomModule, wanted: Wanted, words: Words): string {
  const fields = activeFields(module);
  const { entries } = listEntries(module, { ...wanted, page: 1 }, LIMITS.entries);
  return toCsv(
    fields.map(({ label }) => label),
    entries.map(({ values }) =>
      fields.map((field) => {
        const value = values[field.id];
        if (value === undefined) return null;
        return typeof value === 'object' ? value.name : textOf(field, value, words);
      }),
    ),
    words.comma ? ';' : ',',
  );
}

/** L'apostrophe posée par l'export devant « = », « + », « - » ou « @ » n'est pas dans la valeur */
const unguarded = (cell: string): string => cell.replace(/^'(?=[=+\-@])/, '');

/** Deux clients du même nom : on ne devine pas lequel */
function nameIndex(sql: string, ...params: number[]): (name: string) => number | null {
  const ids = new Map<string, number | null>();
  for (const { id, name } of db()
    .prepare(sql)
    .all(...params) as { id: number; name: string }[]) {
    const key = name.trim().toLowerCase();
    ids.set(key, ids.has(key) ? null : id);
  }
  return (name) => ids.get(name.trim().toLowerCase()) ?? null;
}

/** `write` faux : dit seulement ce que ça donnerait */
export function importCsv(module: CustomModule, text: string, write: boolean): ImportReport {
  const [header, ...lines] = parseCsv(text);
  if (!header || !lines.length)
    throw new BadRequestError('Il me faut une ligne de titres, puis au moins une ligne.');
  if (lines.length > LIMITS.importRows)
    throw new BadRequestError(`${LIMITS.importRows} lignes au plus à la fois.`);
  const left = activeFields(module);
  const columns = header.map((title) => {
    const at = left.findIndex(({ label }) => sameName(label, unguarded(title)));
    return at < 0 ? null : left.splice(at, 1)[0]!;
  });
  if (!columns.some((field) => field?.id === TITLE))
    throw new BadRequestError(
      `Aucune colonne ne s’appelle « ${activeFields(module)[0]!.label} » : c’est le nom de chaque ligne.`,
    );

  const scope = salesScope();
  const clientNamed = nameIndex(
    `SELECT id, COALESCE(name, website, email) AS name FROM live_leads
     WHERE COALESCE(name, website, email) IS NOT NULL ${scope === null ? '' : 'AND assigned_user_id = ?'}`,
    ...(scope === null ? [] : [scope]),
  );
  const personNamed = nameIndex('SELECT id, name FROM users WHERE active = 1');
  const read = (field: CustomField, cell: string) => {
    if (field.type !== 'client' && field.type !== 'person') return readText(field, cell);
    if (!cell) return { ok: true as const, value: null };
    const id = (field.type === 'client' ? clientNamed : personNamed)(cell);
    return id
      ? { ok: true as const, value: id }
      : { ok: false as const, reason: WRONG[field.type] };
  };

  const problems: ImportReport['problems'] = [];
  const ready = lines.flatMap((cells, index) => {
    const changes: Record<string, unknown> = {};
    const wrong: { field: string; reason: string }[] = [];
    columns.forEach((field, at) => {
      if (!field) return;
      const checked = read(field, unguarded(cells[at] ?? ''));
      if (checked.ok) changes[field.id] = checked.value;
      else wrong.push({ field: field.label, reason: checked.reason });
    });
    const { values, problems: more } = checkChanges(module, changes, { whole: true });
    const [first] = [...wrong, ...more];
    if (!first) return [values];
    // La ligne 1 porte les titres
    problems.push({ line: index + 2, ...first });
    return [];
  });
  assertRoom(module, ready.length);
  if (write) transaction(() => ready.forEach((values) => insertEntry(module, values)));
  return {
    columns: header.map((title, at) => ({ header: title, field: columns[at]?.label ?? null })),
    added: ready.length,
    problems: problems.slice(0, 200),
    total: lines.length,
  };
}
