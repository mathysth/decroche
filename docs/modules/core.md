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

| Method                                                         | Permission      | What it does                                                                        |
| -------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------- |
| `clients.list`, `clients.get`                                  | `clients:read`  | Clients, by text, step or tag                                                       |
| `clients.history`                                              | `clients:read`  | What happened with a client                                                         |
| `clients.statuses`, `clients.tags`, `clients.kinds`            | `clients:read`  | The steps, the tags and the kinds of clients                                        |
| `clients.create`, `clients.update`                             | `clients:write` | Add or correct a client                                                             |
| `clients.setStatus`, `clients.addNote`                         | `clients:write` | Move a client to a step, add a note                                                 |
| `calls.list`, `calls.outcomes`                                 | `calls:read`    | Calls, and the possible outcomes                                                    |
| `calls.log`                                                    | `calls:write`   | Log a call, and when to call back                                                   |
| `sales.list`, `sales.get`, `sales.products`                    | `sales:read`    | Sales with what is paid and due, and the products                                   |
| `sales.quote`, `sales.seller`                                  | `sales:read`    | A quote as it was made, and the team’s details to print. Admins only                |
| `sales.create`, `sales.update`                                 | `sales:write`   | Add or correct a sale, and say when it’s paid (`plan`)                              |
| `team.me`                                                      | none            | The person signed in                                                                |
| `team.list`                                                    | `team:read`     | Everyone on the team                                                                |
| `mail.boxes`, `mail.list`, `mail.lines`, `mail.waiting`        | `mail:read`     | The person’s own mailboxes, their messages, and what hasn’t left yet                |
| `mail.get`, `mail.thread`, `mail.images`, `mail.recipient`     | `mail:read`     | One message, what goes with it, its pictures, and whose address it is               |
| `mail.mark`, `mail.showImages`                                 | `mail:write`    | Read or unread, and whose pictures to show                                          |
| `mail.send`                                                    | `mail:write`    | Write or answer, once the person agrees                                             |
| `mail.attachToClient`, `mail.detachFromClient`                 | `mail:write`    | Put a message in a client’s conversation, or take it out. Needs `clients:write` too |
| `search.list`, `search.results`                                | `search:read`   | Searches for new clients, and the companies they found                              |
| `search.start`, `search.stop`, `search.keep`, `search.reject`  | `search:run`    | Look for new clients within the budget, and decide who becomes one                  |
| `ai.write`, `ai.extract`                                       | `ai`            | A text, or an object in the shape you give. Counts in the budget                    |
| `ai.search`                                                    | `ai`            | AI searches the web, and says which pages it really saw                             |
| `web.read`                                                     | `web`           | The text of a public page, and of the ones it links to                              |
| `companies.find`, `companies.get`                              | `web`           | A company in the French register                                                    |
| `data.list`, `data.count`, `data.get`                          | none            | What this module keeps, or another one it `reads`                                   |
| `data.create`, `data.createMany`, `data.update`, `data.remove` | none            | Keep, change, erase                                                                 |
| `files.list`, `files.update`, `files.remove`                   | none            | The files this module keeps: list, rename or move, erase                            |
| `settings.get`                                                 | none            | The module’s settings                                                               |
| `http.json`                                                    | its `hosts`     | Talk to another service. In `server.js`, `{{API_KEY}}` puts the secret              |
| `events.emit`                                                  | none            | Announce one of its own events                                                      |
| `modules.ask`                                                  | none            | Ask another module                                                                  |
| `server.run`, `server.start`                                   | none            | Run an action of its `server.js`, and wait for it or not                            |

Give an entry or a file a `clientId` and it follows that client: hidden from people who don’t follow them, erased with them. An entry
with a `saleId` follows that sale the same way.

`data.update` refuses a change with `since`, the `updatedAt` you read, if someone else changed the entry in between.

In a page only:

| Method                   | What it does                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `ui.toast`, `ui.confirm` | Say it’s done, ask before deleting                                                                         |
| `ui.go`                  | Open one of its pages, or a client. `?month=2026-03` keeps a choice in the address, `./` is the first page |
| `ui.open`                | Open a website in a new tab. Needs `web`                                                                   |
| `ui.reveal`              | In the `found` block: unfold the part it’s in                                                              |
| `ui.writeEmail`          | Open a client’s conversation with an email ready to check and send. Needs `clients:write`                  |
| `ui.mailDrafts`          | The messages this person began for clients in this browser. Needs `mail:read`                              |
| `ui.addClient`           | Open “Add a client”, already filled in. Needs `clients:write`                                              |
| `ui.pickClient`          | Let the person choose a client                                                                             |
| `ui.addSale`             | Let the person add a sale for a client. Needs `sales:write`                                                |
| `ui.addPayment`          | Let an admin note a payment on a sale. Needs `sales:write`                                                 |
| `ui.editSeller`          | Let an admin fill in the team’s details. Needs `sales:write`                                               |
| `files.upload`           | Keep a file the person chose or dropped, 25 MB at most                                                     |
| `ui.viewFile`            | Show one of its files, or an attachment, full size: PDF, picture, Excel, text                              |
| `ui.openFile`            | Save one of its files, or an attachment, on the computer                                                   |
| `ui.download`, `ui.copy` | Save a file, copy a text                                                                                   |

`ui.toast` with `undo: true` shows an “Undo” button, and answers `true` if the person clicks it. `action: 'View client'` puts
your own word on it. It leaves with the page.

## Files

A module keeps files the way it keeps data: no permission to ask, and nobody else’s files in sight.

```js
const file = await core.files.upload({ file: input.files[0], clientId: client.value.id });
await core.data.create({
  collection: 'visits',
  data: { clientId: file.clientId, photoId: file.id },
});
await core.ui.viewFile(file);
```

- `upload` takes a `File` or a `Blob`, from a page only. It gives back `{ id, name, size, clientId, addedBy, addedAt }`, with `size`
  in bytes: `fileSize(file.size)` writes it, `<FileThumb :file="file" />` shows the file small.
- With a `clientId`, the file is hidden from people who don’t follow that client, and erased with them. Without one, the whole team
  sees it. `files.update({ id, clientId })` moves it; `null` gives it back to the team. A new `name` keeps the extension.
- [`files` in `module.json`](./builder.md#whats-in-a-module) says who may change them.
- `reads` never gives files: `files.list` only shows the module’s own. To share one, offer a [service](./communication.md) that says
  what the file is about.
- A module never reads a file’s content back, and the browser never opens one as a page: the app’s viewer shows it, or it’s saved.
- A draft shares its files with the live module, like its data. Deleting a module erases them.
- The content goes to the S3 storage set by `DOCUMENTS_S3_*`, or else to the `files` folder next to the database.

## The person’s mailbox

`mail.*` reads and writes in the mailbox of the person looking at the page. Nobody else’s, not even for an admin, and never from
`server.js`. Nothing is copied into the database.

```js
const [box] = await core.mail.boxes();
const { lines } = await core.mail.list({ boxId: box.id, unread: true });
const mail = await core.mail.get({ boxId: box.id, uid: lines[0].uid });
```

- `folder` is `inbox` or `sent`. `mail.get` marks a received message as read.
- Accepting `mail:read` lets the module read the messages of everyone who opens it. The admin is told so, and a draft waits for that
  yes too.
- `mail.send` asks the person first, showing who it goes to and what it says. Only a module that comes with Décroche, unchanged, sends
  from its own button.
- To a client, it leaves from their conversation and stays there. With `replyTo: { boxId, uid }`, it answers that message.
- `mail.html` was written by a stranger: show it with `<Html>`. Pictures from the web stay hidden until the person asks for them with
  `mail.showImages`; `mail.images` then reads them.
- An attachment is `{ mail: { boxId, folder, uid, index }, name, size }` for `ui.viewFile` and `ui.openFile`. The module never gets
  what’s inside.
- `"when": "mailbox"` on a [page](./builder.md#whats-in-a-module) keeps it out of the menu of people without a mailbox.

## Events

The app announces the events listed in [Talk to other modules](./communication.md#events). A module only hears those it may read:
`lead.*` and `email.*` need `clients:read`, `call.logged` needs `calls:read`, `sale.changed` needs `sales:read`, `find.finished` needs `search:read`. On a page, a
salesperson only hears about their clients.

## Add a method

A method is an entry of `src/server/core/`: a name, one sentence, a permission, the schema of what it takes, what it
returns, and the function. The check, the documentation in the editor and what AI knows all come from there.

Write it for a module you have never heard of. If only one module could ever call it, it belongs in that module, as a
[service](./communication.md).
