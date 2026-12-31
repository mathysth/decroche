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
  { key: 'days', label: 'Jours affichés', type: 'number', default: 3, min: 1, max: 7 },
  { key: 'unit', label: 'Unité', type: 'choice', default: 'c', choices: [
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
      title: 'Visites',
      items: [
        { type: 'field', label: 'Déjà faites', value: String(countVisits(leadId)) },
        { type: 'badge', text: 'À jour', tone: 'ok' },
        { type: 'link', label: 'Voir le plan', url: 'https://example.com' },
      ],
      actions: [{ id: 'add', label: 'Noter une visite' }],
    },
  ],
  runAction: (leadId, actionId) => {
    if (actionId === 'add') addVisit(leadId);
  },
},
```

If a module throws, its block is replaced by the error message. The others still show.

## Tables

```ts
migrations: [
  `CREATE TABLE visits_log (
     id INTEGER PRIMARY KEY,
     lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
     visited_at TEXT NOT NULL
   )`,
],
```

- Prefix each table with the module id.
- Each step runs once per database, in order, in a transaction. Once published, a step never changes: add another.
- Steps run even while the module is off, and after a backup is restored.
- A module that used to be on by default stays on where it is already used with `keepEnabled('<id>')` as a step.
- Read clients from `live_leads`, never from `leads`: that table also holds deleted clients.

Use `db()`, `transaction()` and `nowIso()` from the SDK. For one simple value, `readSetting` and `writeSetting` are enough.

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
