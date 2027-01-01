---
title: Data and routes
sidebar_position: 7
---

# Data and routes

## Fields

The shortest way to add something to every client. No code: they go in the manifest.

```ts
recordFields: [
  { key: 'seats', label: 'Couverts', type: 'number', ask: 'Nombre de couverts en salle' },
  { key: 'service', label: 'Service', type: 'choice', choices: ['Midi', 'Soir', 'Les deux'] },
],
```

With `ask`, the AI looks for the answer on the client's website. Without it, the field is filled by hand. Types are `text`,
`long-text`, `number`, `boolean` and `choice`. Values are stored under `<module>.<key>`, so keys never change once published.

## Settings

Declare them in the manifest. The app draws the form in Settings → Modules, checks the values and stores them.

```ts
settings: [
  { key: 'days', label: 'Days shown', type: 'number', default: 3, min: 1, max: 7 },
  { key: 'unit', label: 'Unit', type: 'choice', default: 'c', choices: [
    { value: 'c', label: 'Celsius' },
    { value: 'f', label: 'Fahrenheit' },
  ] },
],
```

Types are `text`, `longtext`, `number`, `boolean` and `choice`. Read them with `moduleSettings<MySettings>('weather')`, from
`sdk/server` or `sdk/ui`.

:::warning Every signed-in account can read settings

A key goes in `env`, in the manifest. With `inApp: true`, administrators type it in **Settings → Models and budget**: it is
encrypted, and never sent back to the browser. Read it with `apiKey('WEATHER_API_KEY')` from `sdk/server` each time you need it,
so that a new key works at once. Without `inApp`, it is an environment variable of the server.

:::

## Blocks

A block is described, never HTML: the app draws it, so it always looks right.

```ts
lead: {
  blocks: (leadId) => [
    {
      id: 'visits',
      title: 'Visits',
      items: [
        { type: 'field', label: 'Done so far', value: String(countVisits(leadId)) },
        { type: 'badge', text: 'Up to date', tone: 'ok' },
        { type: 'link', label: 'See the map', url: 'https://example.com' },
      ],
      actions: [{ id: 'add', label: 'Log a visit' }],
    },
  ],
  runAction: (leadId, actionId) => {
    if (actionId === 'add') addVisit(leadId);
  },
},
```

If a module throws, its block is replaced by the error message. The others still show.

## Tables

Describe the table in `server/schema.ts`. The core's tables, to point to a client or an account, come from `sdk/database`.

```ts
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import { leads } from '../../../sdk/database.js';

export const visitsLog = sqliteTable('visits_log', {
  id: integer().primaryKey(),
  lead_id: integer()
    .notNull()
    .references(() => leads.id, { onDelete: 'cascade' }),
  visited_at: text().notNull(),
});
```

Then let the migration be written for you, and do it again each time you change the table:

```bash
pnpm db:generate --name add-visits-log
```

Read the file it adds in `drizzle/`, then commit it with your change.

- Prefix each table with the module id.
- Each migration runs once per database, in order. Once published, it never changes: change the table and generate another.
- Migrations run even while the module is off, and after a backup is restored.

### Queries

Queries are written with [Drizzle](https://orm.drizzle.team), never in SQL. `db()`, `transaction()` and `nowIso()` come from
`sdk/server`, operators such as `eq` and `and` from `drizzle-orm`.

```ts
const visits = db()
  .select({ id: visitsLog.id, visited_at: visitsLog.visited_at })
  .from(visitsLog)
  .where(eq(visitsLog.lead_id, leadId))
  .orderBy(desc(visitsLog.visited_at))
  .all();

db().insert(visitsLog).values({ lead_id: leadId, visited_at: nowIso() }).run();
```

- End each query with `.all()`, `.get()` or `.run()`. Without it, nothing runs.
- Read clients from `liveLeads`, never from `leads`: that table also holds deleted clients.
- To change several things together, call `transaction()`, and `db()` inside it.
- `sdk/database` also has the functions Drizzle does not name, such as `total`, `coalesce` or `jsonValue`.

For one simple value, `readSetting` and `writeSetting` are enough.

### Steps written by hand

`migrations`, in `server/index.ts`, is for two cases:

- **A step on the data**, as a function. A module that used to be on by default stays on where it is already used with
  `keepEnabled('<id>')`.
- **A module kept outside this repository.** Its migrations are not in `drizzle/`, so it creates its tables there, one
  `CREATE TABLE` per step. It still describes them in `schema.ts` for its queries.

Each step runs once per database, in order, in a transaction. Once published, a step never changes: add another. Steps run
after the migrations in `drizzle/`, so they find the tables of `schema.ts`. `stepsBeforeDrizzle` is only for the modules that
had tables before Drizzle: leave it out.

## Routes

```ts
const leadRoutes = createLeadRouter();
leadRoutes.post('/visits', (req, res) => {
  const { at } = parseBody(z.object({ at: z.iso.datetime() }), req.body);
  addVisit(idParam(req), at);
  res.json(leadDetail(idParam(req)));
});
```

| Entry point  | Address                       | Who can call it                                    |
| ------------ | ----------------------------- | -------------------------------------------------- |
| `leadRoutes` | `/api/leads/:id/modules/<id>` | Accounts that can see this client. Already checked |
| `routes`     | `/api/modules/<id>`           | Any signed-in account                              |

In `routes`, add `requireAdmin` where needed, and filter by `salesScope()` when you return clients: a sales rep only sees their
own. Throw `NotFoundError` or `ConflictError` to show a message to the user.

## Assistant

`ai.tables` gives the assistant one more table to read, in a copy kept in memory. Everything in it can be repeated to the person
asking, so leave secrets out.

```ts
ai: {
  tables: [
    {
      name: 'visits',
      about: 'visits(client_id, visited_at) : visites faites chez un client.',
      sql: 'SELECT lead_id AS client_id, visited_at FROM app.visits_log WHERE $MINE(lead_id)',
    },
  ],
},
```

`$MINE(column)` keeps the clients this account may see. `$ME(column)` keeps the rows of this account, when the column holds an
account id. Add `adminOnly: true` for what a sales rep must not read.
