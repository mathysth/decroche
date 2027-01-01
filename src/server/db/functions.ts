/** What Drizzle does not name itself: SQLite's functions, ready to use in a query. */
import { getColumns, sql, type Column, type SQL, type SQLWrapper, type Table } from 'drizzle-orm';
import { DrizzleQueryError } from 'drizzle-orm/errors';

type Value = SQLWrapper | string | number | null;

/** First value that is not null */
export const coalesce = <T = unknown>(first: SQLWrapper, ...others: Value[]): SQL<T> =>
  sql<T>`coalesce(${sql.join(
    [first, ...others].map((value) => sql`${value}`),
    sql`, `,
  )})`;

/** Sum as a number, 0 without a row (Drizzle's `sum` gives a text) */
export const total = (value: SQLWrapper): SQL<number> => sql<number>`coalesce(sum(${value}), 0)`;

/** How many rows meet a condition, in a grouped query */
export const countIf = (condition: SQLWrapper | undefined): SQL<number> =>
  sql<number>`coalesce(sum(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;

/** `onConflictDoUpdate({ set: { value: excluded(settings.value) } })`: the value we tried to insert */
export const excluded = <C extends Column>(column: C): SQL<C['_']['data']> =>
  sql`excluded.${sql.identifier(column.name)}`;

/** `onConflictDoUpdate({ target, set: excludedExcept(table, 'id', 'created_at') })`: everything else is replaced */
export function excludedExcept<T extends Table>(
  table: T,
  ...kept: (keyof T['_']['columns'] & string)[]
): Record<string, SQL> {
  return Object.fromEntries(
    Object.entries(getColumns(table))
      .filter(([name]) => !(kept as string[]).includes(name))
      .map(([name, column]) => [name, excluded(column as Column)]),
  );
}

/** Sorts or compares without telling A from a (ASCII letters only) */
export const ignoringCase = (value: SQLWrapper): SQL<string> =>
  sql<string>`${value} COLLATE NOCASE`;

/** Without accents or case, to compare and sort; a number stays a number */
export const simplified = (value: SQLWrapper): SQL<string> => sql<string>`simplify(${value})`;

/** Value inside a JSON text: `jsonValue(table.data, '$.name')` */
export const jsonValue = <T = unknown>(json: SQLWrapper, path: string): SQL<T> =>
  sql<T>`json_extract(${json}, ${path})`;

/** JSON object built from columns or expressions */
export const jsonObject = (fields: Record<string, SQLWrapper>): SQL<string> =>
  sql<string>`json_object(${sql.join(
    Object.entries(fields).map(([name, value]) => sql`${name}, ${value}`),
    sql`, `,
  )})`;

/** JSON array of a value over the rows of a group */
export const jsonArrayOf = (value: SQLWrapper): SQL<string> =>
  sql<string>`json_group_array(${value})`;

/** JSON object over the rows of a group */
export const jsonObjectOf = (key: SQLWrapper, value: SQLWrapper): SQL<string> =>
  sql<string>`json_group_object(${key}, ${value})`;

/** SQLite's error behind a failed query: its `message` and `errcode` say which constraint refused */
export const sqliteError = (error: unknown): unknown =>
  error instanceof DrizzleQueryError ? (error.cause ?? error) : error;

/** What a failure says, to show or log it: SQLite's own words rather than the whole query */
export function errorText(error: unknown): string {
  const cause = sqliteError(error);
  return cause instanceof Error ? cause.message : String(cause);
}
