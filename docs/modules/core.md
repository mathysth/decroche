---
title: The core
sidebar_position: 3
---

# The core

Everything the app can do, as methods. A screen, a module and AI all go through the same functions: same checks, same rights, same
history, same events.

```js
const clients = await core.clients.list({ search: 'bakery' });
```

- One argument, always an object. Always `await`.
- An error is an `Error` whose message can be shown as it is.
- Amounts are whole cents. Moments are ISO in UTC, days are `YYYY-MM-DD`.
- A salesperson only gets their clients, whatever the module asks for.

The editor shows what each method takes and returns.

## Methods

| Method                                                         | Permission      | What it does                                                           |
| -------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------- |
| `clients.list`, `clients.get`                                  | `clients:read`  | Clients, by text, step or tag                                          |
| `clients.history`                                              | `clients:read`  | What happened with a client                                            |
| `clients.statuses`, `clients.tags`, `clients.kinds`            | `clients:read`  | The steps, the tags and the kinds of clients                           |
| `clients.create`, `clients.update`                             | `clients:write` | Add or correct a client                                                |
| `clients.setStatus`, `clients.addNote`                         | `clients:write` | Move a client to a step, add a note                                    |
| `calls.list`, `calls.outcomes`                                 | `calls:read`    | Calls, and the possible outcomes                                       |
| `calls.log`                                                    | `calls:write`   | Log a call, and when to call back                                      |
| `sales.list`, `sales.get`, `sales.products`                    | `sales:read`    | Sales with what is paid and due, and the products                      |
| `sales.create`                                                 | `sales:write`   | Add a sale                                                             |
| `team.me`                                                      | none            | The person signed in                                                   |
| `team.list`                                                    | `team:read`     | Everyone on the team                                                   |
| `ai.write`, `ai.extract`                                       | `ai`            | A text, or an object in the shape you give. Counts in the budget       |
| `ai.search`                                                    | `ai`            | AI searches the web, and says which pages it really saw                |
| `web.read`                                                     | `web`           | The text of a public page, and of the ones it links to                 |
| `companies.find`, `companies.get`                              | `web`           | A company in the French register                                       |
| `data.list`, `data.count`, `data.get`                          | none            | What this module keeps, or another one it `reads`                      |
| `data.create`, `data.createMany`, `data.update`, `data.remove` | none            | Keep, change, erase                                                    |
| `settings.get`                                                 | none            | The module’s settings                                                  |
| `http.json`                                                    | its `hosts`     | Talk to another service. In `server.js`, `{{API_KEY}}` puts the secret |
| `events.emit`                                                  | none            | Announce one of its own events                                         |
| `modules.ask`                                                  | none            | Ask another module                                                     |
| `server.run`, `server.start`                                   | none            | Run an action of its `server.js`, and wait for it or not               |

Give an entry a `clientId` and it follows that client: hidden from people who don’t follow them, erased with them.

In a page only:

| Method                   | What it does                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `ui.toast`, `ui.confirm` | Say it’s done, ask before deleting                                                                         |
| `ui.go`                  | Open one of its pages, or a client. `?month=2026-03` keeps a choice in the address, `./` is the first page |
| `ui.open`                | Open a website in a new tab. Needs `web`                                                                   |
| `ui.reveal`              | In the `found` block: unfold the part it’s in                                                              |
| `ui.pickClient`          | Let the person choose a client                                                                             |
| `ui.download`, `ui.copy` | Save a file, copy a text                                                                                   |

## Events

The app announces the events listed in [Talk to other modules](./communication.md#events). A module only hears those it may read:
`lead.*` and `email.*` need `clients:read`, `call.logged` needs `calls:read`, `sale.changed` needs `sales:read`. On a page, a
salesperson only hears about their clients.

## Add a method

A method is an entry of `src/server/core/`: a name, one sentence, a permission, the schema of what it takes, what it
returns, and the function. The check, the documentation in the editor and what AI knows all come from there.

Write it for a module you have never heard of. If only one module could ever call it, it belongs in that module, as a
[service](./communication.md).
