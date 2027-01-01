# Décroche: instructions for coding agents

Décroche is a small CRM for selling by phone: find companies, call them, write to them, track sales. Node 22.16+,
Express 5, `node:sqlite` with Drizzle, zod, Vue 3, TypeScript. Everything lives in one package.

The core knows nothing about any trade or product. **A new feature is a module** in `src/modules/<id>`, switched on in one
click in Settings → Modules. Change the core only when something is wrong for every user, or when a module needs an entry
point that does not exist yet.

## Adding a feature

Start with a module in `modules/<id>/`, the format people use in the app: `module.json`, `.vue` pages, `server.js`, everything
through `core` and the kit from `decroche`. Copy `modules/expenses`, `modules/places` to describe a trade with no code, `modules/competitors` for one that uses AI and the web, or `modules/documents` for one that keeps files, and read, in this order, [docs/modules/anatomy.md](docs/modules/anatomy.md) (entry point, browser or server, a whole module),
[docs/modules/builder.md](docs/modules/builder.md) and [docs/modules/core.md](docs/modules/core.md). When the core lacks something any module could use, add the method to
`src/server/core/`. Write it in English, `module.json` and the
errors of `server.js` included, with `t('…')` around every displayed text and its French in `locales/fr.json`.

Write a code module only when it needs its own tables or a place inside another screen:

1. Run `pnpm module:new <id> "<Name>" "<What it brings, in one sentence.>"`. The folder is discovered by itself:
   there is nothing to register.
2. Pick the smallest entry point that does the job in [docs/modules/entry-points.md](docs/modules/entry-points.md). A field or a block
   needs no interface code. `find` uses nearly every entry point.
3. Import the core only through `src/sdk/` (`server`, `database`, `ui`, `components`, `shared`). If something is missing
   there, export it from the SDK: do not reach around it.
4. To store data, describe the table in `src/modules/<id>/server/schema.ts` and run `pnpm db:generate --name <what-changes>`:
   [docs/modules/data.md](docs/modules/data.md#tables).
5. To work with another module, use an event, a service, a hook or a slot, never an import:
   [docs/modules/communication.md](docs/modules/communication.md).
6. Write displayed texts in English through `tr()`, with their French in `src/modules/<id>/ui/locales/fr.ts`.
7. Add specs next to pure logic (`*.spec.ts`, vitest).
8. Run `pnpm typecheck`. It checks translations, module boundaries, the documentation and types, and says what to fix.

Restart `pnpm dev` after creating a module: folders are read at startup.

## Where things are

| Path                                                         | What                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `src/modules/<id>/`                                          | One module: `shared/manifest.ts`, `server/index.ts`, `ui/index.ts`     |
| `src/sdk/`                                                   | The only door between modules and the core                             |
| `src/shared/modules.ts`, `trade.ts`                          | Contracts: manifest, blocks, events, record fields, kinds of clients   |
| `src/shared/module-links.ts`                                 | Events, services and hooks between modules                             |
| `src/server/modules/types.ts`                                | Everything a module can plug in on the server                          |
| `src/ui/modules/types.ts`                                    | Everything a module can plug in on the interface                       |
| `src/shared/layout.ts`, `src/ui/layout/arrangement.ts`       | Tabs and blocks arranged in Settings → Menu, tabs and blocks           |
| `src/shared/spaces.ts`, `src/ui/layout/menu.ts`              | The menu: spaces, their pages, what the team and each person changed   |
| `src/server/{routes,services,db}`                            | Core API, business logic, queries                                      |
| `src/server/db/schema/`, `src/modules/<id>/server/schema.ts` | The tables, described with Drizzle                                     |
| `drizzle/`                                                   | Migrations written by `pnpm db:generate`, for the core and the modules |
| `src/ui/{clients,sales,settings}`                            | Core pages, one folder per place in the navigation                     |
| `docs/design-notes.md`                                       | Interface rules. Read it before writing any screen                     |

## Rules

- The core never imports a module, and never names one. `pnpm modules:check` enforces it.
- To change a table, edit its schema, run `pnpm db:generate --name <what-changes>` and commit what it adds in `drizzle/`. A
  published migration never changes: add another one. This also holds for the `migrations` of a module.
- Queries are written with Drizzle, never in SQL, and end with `.all()`, `.get()` or `.run()`. Core tables and SQLite's
  functions come from `src/sdk/database.ts` in a module.
- Published ids (module, kind of client, record field, event) never change: they are stored in databases.
- Read tabs and blocks through `visible(area, items)`, and menu pages through `pages` and `spaces` in `layout/menu.ts`, so the
  team's layout applies.
- Turning a module off deletes nothing.
- A new entry point is described in `docs/modules/entry-points.md`. `pnpm docs:check` enforces it, and compiles the examples.
- Every route that touches a client goes through `leadRoutes` (or the core's lead guard), so a sales rep only reaches their
  own clients. Admin-only routes use `requireAdmin`.
- Read clients from the `liveLeads` view. The `leads` table also holds deleted clients, kept 30 days.
- A change to a sale goes through `auditedSale`, so it is written in the journal (`audit_log`) in the same transaction.
- Never put a secret in `status`, in a log or in an answer. Read environment variables in the module, declare them in `env`.
- Fetch addresses you did not choose with the SDK's `fetchImage`, which refuses private networks.
- Everything is in English: code, comments, file names, routes, stored values, displayed texts, server messages. French lives only
  in the translation files, with "tu", and is always there. The server always answers in English; the screens translate with
  `trServer`.
- Server and shared imports end in `.js`; imports in `ui/` have no extension.
- Never run against `~/.decroche`, the real database. Use `DATA_DIR=$(mktemp -d) PORT=4399 pnpm start`.
