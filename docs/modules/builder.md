---
title: Build a module in the app
sidebar_position: 2
---

# Build a module in the app

Describe what you need and AI writes it: pages, tables, charts, a spreadsheet, slides, a board, anything a web page can show.
It’s real code. You can read it, change it, and publish it when you like it.

1. Go to **Settings → Modules** and press **Create a module**. Only admins see this button.
2. Say what you want, or start from a template: dashboard, spreadsheet, slides, list, or an empty module.
3. The editor opens: AI on one side, the live preview on the other. You see the code being written, and **Code** shows every file.
   When your request could mean two different things, AI asks first: click an answer or type your own.
   Before it says it’s done, it opens the page with your real data and fixes what breaks.
4. Press **Publish**. It’s in the menu for everyone.

AI needs your Claude key. Writing the code yourself needs nothing.

## What’s in a module

New to this? [How a module works](./anatomy.md) says which file starts it, where each one runs, and builds a small one from start to
finish.

| File             | What it’s for                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `module.json`    | Its name, its pages, and what it may use                                                                               |
| `*.vue`          | Its pages, and the parts they share, in Vue 3                                                                          |
| `*.js`, `*.ts`   | Code shared between pages. `.json`, `.css` and `.svg` work too                                                         |
| `server.js`      | Work done with nobody on the page: events, scheduled jobs, services                                                    |
| `locales/*.json` | Its texts in another language: `{ "Building sites": "Chantiers" }` in `fr.json`, errors thrown by `server.js` included |

An import comes from `vue`, from `decroche`, or from another file of the module. There is no npm package to install.

```json
{
  "name": "Building sites",
  "description": "Every site, its step and its client.",
  "icon": "briefcase",
  "category": "follow",
  "pages": [
    { "path": "", "label": "Building sites", "file": "pages/Main.vue" },
    { "path": "site", "label": "Site", "file": "pages/Site.vue", "menu": false }
  ],
  "client": { "label": "Sites", "file": "Client.vue" },
  "clientFields": [
    { "key": "site", "label": "Site", "collection": "sites", "value": "name", "filter": true }
  ],
  "collections": { "sites": { "about": "name, step: todo or done", "remove": "admin" } },
  "permissions": ["sales:read"],
  "hosts": ["api.example.com"],
  "secrets": [{ "name": "API_KEY", "label": "Weather service key" }],
  "events": [{ "name": "done", "about": "A site is finished" }],
  "settings": [{ "key": "goal", "type": "number", "label": "Sites per month", "default": 4 }]
}
```

Only `name` is required. `client` adds a block on each client’s page. `"adminOnly": true` hides the module, its data and its
services from everyone but admins; on a page, it hides only that page. A block with nothing to show goes away with its title.

- `found` adds a block on each company a search finds, before it becomes a client.
- On a page, `"when": "mailbox"` puts it in the menu only for people who connected their mailbox, `"after": "clients"` says where it
  starts in the menu, and `words` helps the ⌘K search find it.
- `sale` adds to every sale: [a block, a menu entry and its lines in the journal](#on-a-sale).
- `clientFields` shows what the module knows in the client list: a column, the export and, with `filter`, a filter. It reads the
  entries that carry a `clientId`. With `"link": { "field": "siteId", "collection": "sites" }`, the value comes from the entry that
  number points to.
- `collections` says what each kind of entry holds, for the assistant and for AI. `update` and `remove` keep a change from a page to
  an `admin`, to its `author` and admins, or to `server.js` alone with `"server"`; `"read": "admin"` and `"create": "admin"` do the same for reading and adding.
  `server.js` checks by itself.
- `assistant` lists what people can ask the app’s assistant to do here: [see below](#from-the-assistant).
- `trade` describes the clients you look for: their kinds, fields on their record, where to search. A module can be just that, with
  no page: see [Another trade](./tutorials/another-trade.md). `"enabledByDefault": false` keeps a module off until an administrator
  switches it on.
- `files` says what [the files it keeps](./core.md#files) are, and who changes them from a page: `update` and `remove` as above, and
  `"team": "admin"` for the ones that belong to no client.
- `"tab": true` in `client` makes it a whole tab on each client’s page, next to their notes, instead of a block. Its view starts with
  `<Page>`, like a page.

### From the assistant

```json
"assistant": [
  {
    "action": "add",
    "label": "Add a building site",
    "input": {
      "name": { "label": "Name" },
      "clientId": { "label": "Client", "format": "client" },
      "budgetCents": { "label": "Budget", "format": "money", "optional": true },
      "step": { "label": "Step", "choices": { "todo": "To do", "done": "Done" }, "optional": true }
    }
  }
]
```

“Add the roof for Bakery Lenoir, 1,250 euros”: the assistant fills in the values, the person reads them and confirms with one click.
Then `action('add', (input) => …)` in `server.js` gets them, with that person’s rights.

- `format` is `money` (cents), `date` or `client` (their number). The app checks each value, and that the person follows that client.
- `about` tells the assistant when to use it, or what a value means. `"adminOnly": true` keeps it for admins.
- The assistant already reads the module’s data. `collections` tells it what it means.

### On a sale

```json
"sale": {
  "label": "Site visit",
  "file": "Sale.vue",
  "menu": { "page": "visit", "label": "Open the visit", "empty": "Plan a visit" },
  "journal": {
    "actions": { "planned": "Visit planned" },
    "fields": { "visitOn": { "label": "Visit date" } },
    "note": "Visit already planned."
  }
}
```

- The block shows on each sale of a client. `useSale()` gives that sale.
- `menu` adds an entry to the menu of a sale. It opens the page `visit/<number of the sale>`, and says `empty` until the module keeps
  something about it. `?from=client` or `?from=deals` tells where to go back.
- `journal` names what the module writes in the sales journal. `core.data.update({ …, log: 'planned' })` writes a line, with the
  `fields` that changed. `"like": "lines"` reads a field as that one of a sale. `note` goes next to anything done to a sale the module
  already knew.

Data about a sale carries its `saleId`: a salesperson only sees it on their own sales, and it’s erased with the sale. To say what a
client owes and when, give the sale a `plan` with `core.sales.update`. It counts while the module is on.

## A page

```vue
<script setup>
import { ref } from 'vue';
import { core, DataTable, Dialog, Field, on, Page, useAsync } from 'decroche';

const { data: sites, reload } = useAsync(() => core.data.list({ collection: 'sites' }), []);
const adding = ref(false);
const name = ref('');
on('sale.changed', reload);

async function add() {
  await core.data.create({ collection: 'sites', data: { name: name.value, step: 'todo' } });
  adding.value = false;
  await reload();
}
</script>

<template>
  <Page title="Building sites">
    <template #actions>
      <button class="btn primary" @click="adding = true">Add a site</button>
    </template>
    <DataTable :rows="sites" :columns="[{ key: 'name', label: 'Site' }]" searchable />
    <Dialog v-if="adding" title="New site" :submit="add" @close="adding = false">
      <Field label="Name"><input v-model="name" /></Field>
    </Dialog>
  </Page>
</template>
```

`core` is the whole app: [every method, every permission](./core.md).

## The kit

These have the look of the app and work with a keyboard and on a phone.

| Component                                                      | What it is                                                                   |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `Page`, `Grid`, `Card`, `Empty`                                | The page, its columns, a block, an empty screen                              |
| `Split`                                                        | A list on the left, what’s open on the right; one after the other on a phone |
| `Stat`                                                         | One number that matters, and how it changed                                  |
| `DataTable`                                                    | A table you can sort, search and select in                                   |
| `Chart`                                                        | `bar`, `line`, `area`, `pie`, `donut`, with their legend and their values    |
| `Sheet`                                                        | A spreadsheet: formulas, copy and paste with Excel                           |
| `Slides`                                                       | Slides edited in place, full screen, saved as PDF                            |
| `Board`                                                        | Cards dragged between columns                                                |
| `ClientLink`, `Status`                                         | A client’s name, which opens their page, and their step                      |
| `Link`                                                         | A link to a page of the module, of the app, or to a website                  |
| `EditableText`, `RichText`                                     | A long text you correct in place, or only read                               |
| `Paper`                                                        | A document in A4 pages: read it, print it, save it as PDF                    |
| `Company`                                                      | The company behind a name, from the French register                          |
| `Chip`                                                         | A label you can take off                                                     |
| `Dialog`, `Field`, `Select`, `Segmented`, `Switch`, `Checkbox` | Forms                                                                        |
| `Face`                                                         | A round with the first letter of a name                                      |
| `Html`                                                         | HTML written by someone else, an email: cleaned, isolated, at its own height |
| `FileThumb`                                                    | A file of the module, small                                                  |
| `Fold`, `Menu`, `Icon`, `Spinner`                              | A part that opens on demand, and the rest                                    |

| Function                                                                                                  | What it does                                                        |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `core`                                                                                                    | Calls the app                                                       |
| `on`                                                                                                      | Runs when something happens, while the page is open                 |
| `useAsync`                                                                                                | Reads data when the page opens: `data`, `error`, `reload`           |
| `useClient`, `useFound`, `useSale`                                                                        | The client, the company or the sale on screen, in its block         |
| `useUnsaved`                                                                                              | Asks before leaving a page with unsaved text                        |
| `kept`                                                                                                    | A value kept in the person’s browser: a draft, how they like a list |
| `usePlace`                                                                                                | The page and what follows it in the address                         |
| `useSettings`                                                                                             | The settings declared in `module.json`                              |
| `t`                                                                                                       | A text, in the person’s language when `locales/` has it             |
| `cents`                                                                                                   | An amount typed in a field, in whole cents                          |
| `money`, `number`, `percent`, `date`, `dateTime`, `ago`, `month`, `today`, `moment`, `fileSize`, `locale` | Show values in the person’s language                                |

Anything else is plain HTML, SVG and CSS. Use the colours of the app through its variables: `--text`, `--primary`, `--chart-1` to
`--chart-7`.

## server.js

```js
import { action, core, on, service, task } from 'decroche';

on('sale.changed', async ({ clientId, data }) => {
  if (data.action !== 'sale.created' || !clientId) return;
  await core.data.create({ collection: 'sites', data: { clientId, step: 'todo' } });
});

action('close', async ({ id }) => {
  const site = await core.data.update({ collection: 'sites', id, data: { step: 'done' } });
  await core.events.emit({ name: 'done', clientId: site.clientId });
});

service('open', async () => core.data.count({ collection: 'sites', where: { step: 'todo' } }));

task('reminder', 'day', async () => {
  /* once a day */
});
```

- `on` reacts to an event of the app or of another module.
- `action` is what a page asks for with `core.server.run`.
- `service` is what another module asks for with `core.modules.ask`.
- `task` runs every `hour` or every `day`.

Each run starts fresh: keep anything you need in `core.data`. A run gets one second of computing and two minutes in all.

Reading a website takes longer. Launch the action with `core.server.start`: nobody waits for it, and it gets ten minutes. Note in
`core.data` that it started, and announce the end with an event so the page can read again.

## Modules together

Each module keeps its own data, and only it can change or delete that data. Delete a module and the others lose nothing.

To **read** another module’s data, name it in `reads`. An admin accepts it once, and a person still sees only what they may see:

```json
{ "name": "Budget", "reads": ["expenses"] }
```

```js
const expenses = await core.data.list({ module: 'expenses', collection: 'expenses' });
```

To have it **do** something, listen to its events or ask for a service:

```js
// In “billing”
on('sites.done', async ({ clientId }) => {
  const open = await core.modules.ask({ service: 'sites.open' });
});
```

`sites` is the module’s identifier, the last part of its address. AI knows the data, events and
services of your other modules.

## What a module can’t do

Pages run in a closed frame, and `server.js` in its own small engine. A module can’t read the session, the database, the disk or
your keys. It has only `core`, with the rights of the person using it: a salesperson sees their clients, never the others.

- It lists what it needs in `permissions`, `hosts` and `reads`. An admin accepts the list before anything changes or leaves the app.
- An update that asks for more waits for a new yes.
- You type the values of its `secrets`. Its code never sees them: `core.http.json` puts them in the request, and only from
  `server.js`. A page asks for an `action`, so nobody can use your key for anything else.

That’s why you can try a module someone sends you. Read what it asks for first, as you would for a phone app.

## Drafts and versions

- You work on a draft. People keep the published version until you publish again.
- Every published version is kept. **Versions** brings one back into the editor.
- When the preview breaks, AI gets the error and fixes it once by itself. After that, press **Fix with AI**.
- **Go back to before** takes back one answer from AI.
- **Export the module** saves it as a file, without its data. **Import a module someone sent you** adds it as a draft.
- Turned off, a module leaves the menu and keeps its data. Deleted, its data goes too.

## The modules that come with Décroche

Ours are written the same way, in the `modules/` folder, on the same core. Nothing is reserved for them: **Expenses** is a small one
to read, **Competitors** a large one: AI, the web, a client block and long jobs.

- They install themselves and follow the updates of Décroche.
- Change one and it’s yours: updates leave it alone. **Back to the original** undoes that, and keeps its data.
- They can be turned off, not deleted.

To offer one to everyone, add a folder to `modules/` with the exported files.

## Limits

60 files, 200 KB per file, 1 MB per module, 50,000 entries, 3 MB per entry, 20,000 files, 25 MB per file.

Just a list with fields? [Make it with a form](./no-code.md), without AI or code. Need your own tables, or a page inside the find screen? [Write a
code module](./quick-start.md).
