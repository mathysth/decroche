/** Les entrées : les lire selon ce que le compte a le droit de voir, les écrire selon la définition du module */
import {
  assertLeadAccess,
  BadRequestError,
  currentUserId,
  db,
  NotFoundError,
  nowIso,
  salesScope,
  transaction,
} from '../../../sdk/server.js';

import {
  activeFields,
  fieldsOf,
  findField,
  isLinked,
  LIMITS,
  TITLE,
  type CustomField,
  type CustomModule,
} from '../shared/definition.js';
import {
  NONE,
  PAGE_SIZE,
  type BoardColumn,
  type Entry,
  type EntryPage,
  type EntryValue,
  type FoundEntry,
  type Wanted,
} from '../shared/entries.js';
import { checkValue, WRONG, type Stored } from '../shared/values.js';
import { usableModules } from './definitions.js';
import { all, filtered, matching, orderBy, reachable, visibleTo, type Sql } from './query.js';
import { searchText } from './search-text.js';

interface Row {
  id: number;
  title: string;
  data: string;
  created_at: string;
  updated_at: string;
  author: string | null;
}
const COLUMNS = `e.id, e.title, e.data, e.created_at, e.updated_at,
  (SELECT u.name FROM users u WHERE u.id = e.created_by) AS author`;

/** Un client supprimé n'y est pas ; il revient avec lui */
function toEntries(module: CustomModule, rows: readonly Row[]): Entry[] {
  const links = db()
    .prepare(
      `SELECT l.entry_id, l.field_id, COALESCE(c.id, u.id) AS id,
         COALESCE(u.name, c.name, c.website, c.email, '') AS name
       FROM custom_links l
       LEFT JOIN live_leads c ON c.id = l.lead_id LEFT JOIN users u ON u.id = l.user_id
       WHERE l.entry_id IN (SELECT value FROM json_each(?)) AND COALESCE(c.id, u.id) IS NOT NULL`,
    )
    .all(JSON.stringify(rows.map(({ id }) => id))) as {
    entry_id: number;
    field_id: string;
    id: number;
    name: string;
  }[];
  const byEntry = new Map<number, Record<string, EntryValue>>();
  for (const { entry_id, field_id, id, name } of links)
    byEntry.set(entry_id, { ...byEntry.get(entry_id), [field_id]: { id, name } });
  const fields = activeFields(module);
  return rows.map((row) => {
    const data = JSON.parse(row.data) as Record<string, EntryValue>;
    const known: Record<string, EntryValue> = {
      ...data,
      ...byEntry.get(row.id),
      [TITLE]: row.title,
    };
    return {
      id: row.id,
      values: Object.fromEntries(
        fields.flatMap(({ id }) => (known[id] === undefined ? [] : [[id, known[id]]])),
      ),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.author,
    };
  });
}

const narrowed = (module: CustomModule, { q, filters }: Pick<Wanted, 'q' | 'filters'>): Sql =>
  all([
    reachable(module, salesScope()),
    ...(q ? [matching(q)] : []),
    ...filters.map((filter) => filtered(filter, currentUserId())),
  ]);

function readRows(
  { text, params }: Sql,
  order: Sql,
  down: boolean,
  limit: number,
  offset = 0,
): Row[] {
  return db()
    .prepare(
      `SELECT ${COLUMNS}, ${order.text} AS sort_key FROM custom_entries e WHERE ${text}
       ORDER BY sort_key IS NULL, simplify(sort_key) ${down ? 'DESC' : 'ASC'}, sort_key ${down ? 'DESC' : 'ASC'}, e.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...order.params, ...params, limit, offset) as unknown as Row[];
}

/** `limit` : tout pour un export, une page sinon */
export function listEntries(
  module: CustomModule,
  wanted: Wanted,
  limit: number = PAGE_SIZE,
): EntryPage {
  const where = narrowed(module, wanted);
  const amounts = fieldsOf(module, 'amount');
  const sums = amounts.map((_, at) => `, SUM(json_extract(e.data, '$.' || ?)) AS total${at}`);
  const counted = db()
    .prepare(`SELECT COUNT(*) AS n ${sums.join('')} FROM custom_entries e WHERE ${where.text}`)
    .get(...amounts.map(({ id }) => id), ...where.params) as Record<string, number | null>;
  const rows = readRows(
    where,
    orderBy(findField(module, wanted.sort), wanted.sort),
    wanted.down,
    limit,
    (wanted.page - 1) * limit,
  );
  return {
    entries: toEntries(module, rows),
    count: counted.n ?? 0,
    totals: Object.fromEntries(amounts.map(({ id }, at) => [id, counted[`total${at}`] ?? 0])),
  };
}

/** Une colonne par réponse, dans leur ordre ; une réponse retirée ne reste que si elle sert encore */
export function readBoard(module: CustomModule, field: CustomField, wanted: Wanted): BoardColumn[] {
  const where = narrowed(module, wanted);
  const [amount] = fieldsOf(module, 'amount');
  const groups = db()
    .prepare(
      `SELECT COALESCE(json_extract(e.data, '$.' || ?), ?) AS id, COUNT(*) AS n,
         SUM(json_extract(e.data, '$.' || ?)) AS total
       FROM custom_entries e WHERE ${where.text} GROUP BY 1`,
    )
    .all(field.id, NONE, amount?.id ?? NONE, ...where.params) as {
    id: string;
    n: number;
    total: number | null;
  }[];
  const asked = wanted.filters.find((filter) => filter.field.id === field.id);
  const shown = (id: string) => asked?.kind !== 'among' || asked.values.includes(id);
  const choices = [...(field.choices ?? []), { id: NONE, removed: true as const }];
  return choices.flatMap(({ id, removed }): BoardColumn[] => {
    const group = groups.find((one) => one.id === id);
    if (!shown(id) || (removed && !group)) return [];
    const only = filtered({ field, kind: 'among', values: [id] }, null);
    return [
      {
        id,
        count: group?.n ?? 0,
        total: amount ? (group?.total ?? 0) : null,
        entries: group
          ? toEntries(
              module,
              readRows(
                all([where, only]),
                orderBy(findField(module, wanted.sort), wanted.sort),
                wanted.down,
                PAGE_SIZE,
              ),
            )
          : [],
      },
    ];
  });
}

export function getEntry(module: CustomModule, id: number): Entry {
  const { text, params } = all([
    { text: 'e.id = ?', params: [id] },
    reachable(module, salesScope()),
  ]);
  const row = db()
    .prepare(`SELECT ${COLUMNS} FROM custom_entries e WHERE ${text}`)
    .get(...params) as unknown as Row | undefined;
  if (!row) throw new NotFoundError('Entrée introuvable');
  return toEntries(module, [row])[0]!;
}

/** Celles d'un client déjà vérifié pour ce compte, par un champ que le module a encore */
export function entriesOfLead(module: CustomModule, leadId: number): Entry[] {
  const { text, params } = all([
    reachable(module, salesScope()),
    {
      text: `EXISTS (SELECT 1 FROM custom_links l WHERE l.entry_id = e.id AND l.lead_id = ?
        AND l.field_id IN (SELECT value FROM json_each(?)))`,
      params: [leadId, JSON.stringify(fieldsOf(module, 'client').map(({ id }) => id))],
    },
  ]);
  return toEntries(
    module,
    readRows({ text, params }, { text: 'e.id', params: [] }, true, PAGE_SIZE),
  );
}

export function findEntries(words: string, limit: number): FoundEntry[] {
  const found: FoundEntry[] = [];
  for (const module of usableModules()) {
    const where = all([reachable(module, salesScope()), matching(words)]);
    found.push(
      ...(
        db()
          .prepare(
            `SELECT e.id, e.title FROM custom_entries e WHERE ${where.text} ORDER BY e.id DESC LIMIT ?`,
          )
          .all(...where.params, limit - found.length) as { id: number; title: string }[]
      ).map((entry) => ({ ...entry, module: module.id })),
    );
    if (found.length >= limit) break;
  }
  return found;
}

/* ---- Écrire ----------------------------------------------------------------------------------------------------------- */

export type Changes = Readonly<Record<string, unknown>>;
export interface Problem {
  field: string;
  reason: string;
}
/** Ce que la personne n'a pas le droit de choisir se refuse avec les mêmes mots que ce qui n'existe pas */
function checkLink(field: CustomField, id: number, before: number | null): string | null {
  if (id === before) return null;
  if (field.type === 'client') {
    try {
      assertLeadAccess(id);
      return null;
    } catch (error) {
      if (error instanceof NotFoundError) return WRONG.client;
      throw error;
    }
  }
  // Un commercial ne voit pas la liste de l'équipe : il ne confie qu'à lui
  const scope = salesScope();
  if (scope !== null && scope !== id) return WRONG.person;
  return db().prepare('SELECT 1 FROM users WHERE id = ? AND active = 1').get(id)
    ? null
    : WRONG.person;
}

/** Les valeurs reçues, vérifiées par la définition. `whole` : une entrée neuve, où rien d'obligatoire ne manque. */
export function checkChanges(
  module: CustomModule,
  changes: Changes,
  { whole, links = {} }: { whole: boolean; links?: Readonly<Record<string, number>> },
): { values: Map<CustomField, Stored | null>; problems: Problem[] } {
  const values = new Map<CustomField, Stored | null>();
  const problems: Problem[] = [];
  const fields = activeFields(module);
  for (const id of Object.keys(changes))
    if (!fields.some((field) => field.id === id))
      throw new BadRequestError('Ce module a changé. Recharge la page pour voir ses champs.');
  for (const field of fields) {
    if (!whole && !(field.id in changes)) continue;
    const checked = checkValue(field, changes[field.id]);
    const linkProblem =
      checked.ok && checked.value !== null && isLinked(field)
        ? checkLink(field, Number(checked.value), links[field.id] ?? null)
        : null;
    if (!checked.ok || linkProblem)
      problems.push({
        field: field.label,
        reason: linkProblem ?? (checked as { reason: string }).reason,
      });
    else if (field.required && checked.value === null)
      problems.push({ field: field.label, reason: 'à remplir.' });
    else values.set(field, checked.value);
  }
  return { values, problems };
}
function refuse([problem]: readonly Problem[]): void {
  if (problem) throw new BadRequestError(`« ${problem.field} » : ${problem.reason}`);
}

function saveLinks(entryId: number, values: ReadonlyMap<CustomField, Stored | null>): void {
  for (const [field, value] of values) {
    if (!isLinked(field)) continue;
    db()
      .prepare('DELETE FROM custom_links WHERE entry_id = ? AND field_id = ?')
      .run(entryId, field.id);
    if (value === null) continue;
    const client = field.type === 'client';
    db()
      .prepare(
        'INSERT INTO custom_links (entry_id, field_id, lead_id, user_id) VALUES (?, ?, ?, ?)',
      )
      .run(entryId, field.id, client ? Number(value) : null, client ? null : Number(value));
  }
}
/** Le nom a sa colonne, les liens leur table : le reste va dans `data` */
function merged(
  data: Record<string, Stored>,
  values: ReadonlyMap<CustomField, Stored | null>,
): Record<string, Stored> {
  const next = { ...data };
  for (const [field, value] of values) {
    if (field.id === TITLE || isLinked(field)) continue;
    if (value === null) delete next[field.id];
    else next[field.id] = value;
  }
  return next;
}

export function countEntries(moduleId: string): number {
  return (
    db().prepare('SELECT COUNT(*) AS n FROM custom_entries WHERE module_id = ?').get(moduleId) as {
      n: number;
    }
  ).n;
}
/** Sans revérifier : `values` sort de `checkChanges` */
export function insertEntry(
  module: CustomModule,
  values: ReadonlyMap<CustomField, Stored | null>,
): number {
  const title = String([...values].find(([field]) => field.id === TITLE)![1]);
  const data = merged({}, values);
  const { lastInsertRowid } = db()
    .prepare(
      `INSERT INTO custom_entries (module_id, title, data, search, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      module.id,
      title,
      JSON.stringify(data),
      searchText(module, title, data),
      currentUserId(),
      nowIso(),
      nowIso(),
    );
  saveLinks(Number(lastInsertRowid), values);
  return Number(lastInsertRowid);
}

export const assertRoom = (module: CustomModule, more: number): void => {
  if (countEntries(module.id) + more > LIMITS.entries)
    throw new BadRequestError(`${LIMITS.entries} lignes au plus dans un module.`);
};

export function createEntry(module: CustomModule, changes: Changes): Entry {
  const { values, problems } = checkChanges(module, changes, { whole: true });
  refuse(problems);
  assertRoom(module, 1);
  return getEntry(
    module,
    transaction(() => insertEntry(module, values)),
  );
}

/** Seuls les champs envoyés changent : un client supprimé, qu'on ne voit plus, garde sa place */
export function updateEntry(module: CustomModule, id: number, changes: Changes): Entry | null {
  const before = getEntry(module, id);
  const links = Object.fromEntries(
    Object.entries(before.values).flatMap(([field, value]) =>
      typeof value === 'object' ? [[field, value.id]] : [],
    ),
  );
  const { values, problems } = checkChanges(module, changes, { whole: false, links });
  refuse(problems);
  transaction(() => {
    const row = db().prepare('SELECT title, data FROM custom_entries WHERE id = ?').get(id) as {
      title: string;
      data: string;
    };
    const renamed = [...values].find(([field]) => field.id === TITLE);
    const title = renamed ? String(renamed[1]) : row.title;
    const data = merged(JSON.parse(row.data) as Record<string, Stored>, values);
    db()
      .prepare(
        'UPDATE custom_entries SET title = ?, data = ?, search = ?, updated_at = ? WHERE id = ?',
      )
      .run(title, JSON.stringify(data), searchText(module, title, data), nowIso(), id);
    saveLinks(id, values);
  });
  // Confiée à quelqu'un d'autre, elle peut ne plus être à cette personne
  try {
    return getEntry(module, id);
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

/** Récupérable 30 jours, comme un client ; le temps d'un « Annuler » suffit d'habitude */
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;
export function purgeDeleted(): void {
  db()
    .prepare('DELETE FROM custom_entries WHERE deleted_at < ?')
    .run(new Date(Date.now() - KEPT_MS).toISOString());
}
export function deleteEntry(module: CustomModule, id: number): void {
  getEntry(module, id);
  purgeDeleted();
  db().prepare('UPDATE custom_entries SET deleted_at = ? WHERE id = ?').run(nowIso(), id);
}
export function restoreEntry(module: CustomModule, id: number): Entry {
  const { text, params } = visibleTo(module, salesScope());
  db()
    .prepare(
      `UPDATE custom_entries AS e SET deleted_at = NULL WHERE e.id = ? AND e.module_id = ? AND (${text})`,
    )
    .run(id, module.id, ...params);
  return getEntry(module, id);
}
