---
title: How a module works
sidebar_position: 2.5
---

# How a module works

Which file starts it, where each one runs, and a small module written from start to finish. Everything here is true for a module
made in the app and for one in the `modules/` folder: the format is the same.

## Where it starts

`module.json` is the entry point, and the only required file. Décroche reads it first, and it names the other views: a page or a
block that isn’t declared there never shows. There is no `main.js` and nothing to register.

Two things are found by their name instead: `server.js`, and the `locales` folder.

| File                            | Declared in `module.json` | Runs in     | When                                           |
| ------------------------------- | ------------------------- | ----------- | ---------------------------------------------- |
| `pages/Main.vue`                | `pages[].file`            | The browser | Someone opens the page                         |
| `Client.vue`                    | `client.file`             | The browser | Someone opens a client                         |
| `Found.vue`                     | `found.file`              | The browser | Someone opens a company found by a search      |
| `Sale.vue`                      | `sale.file`               | The browser | Someone looks at a sale                        |
| `server.js`                     | No, found by its name     | The server  | Something calls it, even with nobody on screen |
| `locales/fr.json`, `en.json`    | No, found by their name   | Both        | A text is shown                                |
| `parts/*.vue`, any other `*.js` | No, imported by a file    | Both or one | The file that imports them runs                |

`Client.vue`, `Found.vue` and `Sale.vue` are names we chose. Only the `file` in `module.json` counts.

## Browser or server

**A view** (`.vue`) runs in a closed frame in the person’s browser. It shows things, and reads and writes with `core`. Close the tab
and it stops.

**`server.js`** has no screen: no `vue`, no components. It wakes up for one job, then stops, and remembers nothing from one job to
the next. It only holds four things:

| In `server.js`               | Who calls it                                                           |
| ---------------------------- | ---------------------------------------------------------------------- |
| `on('sale.changed', …)`      | Décroche or another module, when that happens                          |
| `action('plan', …)`          | A page with `core.server.run` or `core.server.start`, or the assistant |
| `service('next', …)`         | Another module, with `core.modules.ask`                                |
| `task('reminder', 'day', …)` | The clock, every `hour` or every `day`                                 |

Most modules don’t need one. Add it when the answer to one of these is yes:

- Must it happen when nobody has the page open?
- Is it long: AI reading a website, many entries to go through?
- Does it use a key from `secrets`?
- Must a rule hold whatever a page asks: a contract that no longer changes, something only an admin may do?
- Should the assistant be able to do it?

Otherwise the page calls `core.data`, `core.clients` or `core.ai` by itself.

**A plain `.js` file** is shared code: dates, totals, checks. If `server.js` imports it, it can’t import `vue` or a view. Keep the
rules there, and both sides follow the same ones.

Nothing is shared in memory between a page and `server.js`. They meet in `core.data`, and an event says it’s time to read again:

1. The page calls `core.server.start({ name: 'read', input: { id } })`.
2. `action('read')` works, writes the result in `core.data`, then calls `core.events.emit({ name: 'read' })`.
3. The page has `on('<module>.read', reload)`, and shows the result.

## A whole module

**Visits** plans visits to clients: a page with all of them, a block on each client, one added by itself after each sale, and one
you can dictate to the assistant.

```
modules/visits/
  module.json        what it is, and where its views are
  visits.js          rules shared by the views and server.js
  pages/Visits.vue   the page in the menu
  Client.vue         the block on a client
  server.js          what happens without the page
  locales/fr.json    its texts in French
```

### module.json

```json title="modules/visits/module.json"
{
  "name": "Visits",
  "description": "The visits you planned, client by client.",
  "icon": "calendar",
  "category": "follow",
  "pages": [{ "path": "", "label": "Visits", "file": "pages/Visits.vue" }],
  "client": { "label": "Visits", "file": "Client.vue" },
  "collections": {
    "visits": { "about": "planned visits, client_id and data = { day, done }" }
  },
  "assistant": [
    {
      "action": "plan",
      "label": "Plan a visit",
      "input": {
        "clientId": { "label": "Client", "format": "client" },
        "day": { "label": "Day", "format": "date" }
      }
    }
  ],
  "events": [{ "name": "planned", "about": "A visit was planned" }],
  "permissions": ["clients:read", "sales:read"]
}
```

`events` names what the module announces: `core.events.emit` refuses anything else. `sales:read` is there because `server.js` listens to sales. Without it, Décroche refuses the module and says which line needs it.

### visits.js

```js title="modules/visits/visits.js"
/** A visit ready to be kept; a sentence if something is wrong */
export function clean({ clientId, day }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) throw new Error('Choose a day.');
  return { clientId, day, done: false };
}
export const byDay = (visits) => [...visits].sort((a, b) => a.day.localeCompare(b.day));
```

### pages/Visits.vue

```vue title="modules/visits/pages/Visits.vue"
<script setup>
import { core, date, on, t, useAsync } from 'decroche';

import { byDay } from '../visits.js';

const { data, error, reload } = useAsync(async () => {
  const visits = await core.data.list({ collection: 'visits', where: { done: false } });
  const clients = await core.clients.list({ ids: visits.map(({ clientId }) => clientId) });
  const names = new Map(clients.map(({ id, name }) => [id, name]));
  return byDay(visits).map((visit) => ({ ...visit, name: names.get(visit.clientId) }));
});
// server.js added one: read again
on('visits.planned', reload);

async function finish({ id }) {
  await core.data.update({ collection: 'visits', id, data: { done: true } });
  await reload();
}
</script>

<template>
  <Page :title="t('Visits')">
    <p v-if="error" class="danger-text" role="alert">{{ error }}</p>
    <Spinner v-else-if="!data" />
    <Empty v-else-if="!data.length" :title="t('No visit planned')" />
    <ul v-else class="list-plain">
      <li v-for="visit in data" :key="visit.id" class="row">
        <ClientLink :id="visit.clientId" :name="visit.name" />
        {{ date(visit.day) }}
        <button type="button" class="btn sm" @click="finish(visit)">{{ t('Done') }}</button>
      </li>
    </ul>
  </Page>
</template>
```

### Client.vue

```vue title="modules/visits/Client.vue"
<script setup>
import { ref } from 'vue';
import { core, date, t, today, useAsync, useClient } from 'decroche';

import { byDay, clean } from './visits.js';

const client = useClient();
const { data: visits, reload } = useAsync(async () =>
  byDay(await core.data.list({ collection: 'visits', clientId: client.value.id })),
);
const day = ref(today());
async function add() {
  await core.data.create({
    collection: 'visits',
    data: clean({ clientId: client.value.id, day: day.value }),
  });
  await reload();
}
</script>

<template>
  <p v-for="visit in visits" :key="visit.id">{{ date(visit.day) }}</p>
  <form class="row" @submit.prevent="add">
    <input v-model="day" type="date" required :aria-label="t('Day')" />
    <button type="submit" class="btn sm">{{ t('Plan a visit') }}</button>
  </form>
</template>
```

`clientId` in an entry ties it to that client: hidden from people who don’t follow them, erased with them.

### server.js

```js title="modules/visits/server.js"
import { action, core, on } from 'decroche';

import { clean } from './visits.js';

async function plan(input) {
  const visit = await core.data.create({ collection: 'visits', data: clean(input) });
  await core.events.emit({ name: 'planned', clientId: visit.clientId });
  return visit;
}

/** “Plan a visit to Bakery Lenoir on Tuesday”, said to the assistant */
action('plan', plan);

/** Each new sale gets a visit a week later, even when nobody has this module open */
on('sale.changed', async ({ clientId, data }) => {
  if (data.action !== 'sale.created' || !clientId) return;
  const day = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  await plan({ clientId, day });
});
```

### locales/fr.json

```json title="modules/visits/locales/fr.json"
{
  "Visits": "Visites",
  "The visits you planned, client by client.": "Les visites prévues, client par client.",
  "planned visits, client_id and data = { day, done }": "les visites prévues, client_id et data = { day, done }",
  "A visit was planned": "Une visite a été prévue",
  "Plan a visit": "Prévoir une visite",
  "Client": "Client",
  "Day": "Jour",
  "Choose a day.": "Choisis un jour.",
  "No visit planned": "Aucune visite prévue",
  "Done": "C’est fait"
}
```

The text you write is the key. This covers the texts in `t('…')`, those of `module.json`, and the errors of `server.js`. Values go in
braces: `t('{count} {count:visit|visits}', { count })`. The other way round works too: write in French and add `locales/en.json`.

## Try it

- **In the app**: the preview follows each change, and each error comes with its file and its line. The AI in the editor already has
  this format, the whole kit, every method of the core and the data of your other modules: just describe what you want.
- **In the `modules/` folder**: run `DATA_DIR=$(mktemp -d) pnpm dev`, and restart it after each change, because the folder is read at
  startup. Then `pnpm typecheck` and `pnpm lint`. Put the specs next to the plain `.js` files: `visits.spec.js`.

## When it doesn’t work

| What you see                               | Why                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| A view never shows                         | It isn’t declared in `module.json`, or its `path` is wrong                           |
| “… is not in decroche”                     | That name isn’t in [the kit](./builder.md#the-kit); `server.js` has a shorter list   |
| `server.js` refuses `vue`                  | It imports a file that imports `vue` or a view. Move the shared part to its own file |
| `on` is never called                       | The permission for that event is missing, or the module is off                       |
| A variable of `server.js` is empty again   | Each job starts fresh. Keep it in `core.data`                                        |
| The page doesn’t show what `server.js` did | Nothing told it: emit an event and listen to it with `on`                            |
| An action stops after two minutes          | Launch it with `core.server.start`, which gives it ten                               |

Next: [every field of `module.json` and the kit](./builder.md), [every method of `core`](./core.md),
[events and services](./communication.md).
