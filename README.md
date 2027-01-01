<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg" />
    <img src=".github/assets/logo.svg" width="260" alt="Décroche" />
  </picture>
</p>
<p align="center">
  <a href="#getting-started">Getting started</a> |
  <a href="#modules">Modules</a> |
  <a href="./docs/modules/index.md">Docs</a> |
  <a href="./CONTRIBUTING.md">Contributing</a>
</p>

Décroche is an open source CRM that also finds your clients. Say who you are looking for, and it searches the web and open business databases, checks each result, and puts the good ones in your list, ready to call.

You bring your own AI key and pay your AI provider directly, with a monthly cap that you set. The name is French for “pick up the phone”.

- Finds leads and shows where each detail comes from
- Shows who to call, write to or meet today
- Sends quotes, tracks payments, and keeps every email in the conversation
- Built from modules you switch on and off, and new ones you describe to AI
- A menu you arrange into your own workspaces
- Runs on your own server, from a single SQLite file
- In English and in French

![A client in Décroche: what to do next, contact details and sales follow-up](.github/assets/client.png)

## Why Décroche?

Lead databases and CRMs are usually two subscriptions, billed per person, and the AI is one more on top. Décroche does both jobs in one small app.

- **Search in your own words**  
  “Bakeries in Nantes with an old website.” It works out the criteria, looks in Sirene (the French company register), OpenStreetMap, Overture Maps, Foursquare and on the web, then removes duplicates and people you already know.

- **Add your own sources**  
  Paste the address of any API, try it out, then click on the fields that matter: it becomes a source like the others. A service you wrote can supply leads too, and a CSV file works as well.

- **Checked, with evidence**  
  Each lead gets a score and the reasons behind it. A phone number or an email address comes with the page it was read on.

- **It learns what you turn down**  
  Reject a few leads and say why: the next search takes it into account.

- **One list of what to do**  
  Calls, emails, meetings and follow-ups come up on the right day. Log a call in one click, with its outcome and the date to call back.

- **Email from your own mailbox**  
  Read and answer without leaving the app, or send a short sequence that stops when they reply. Sequences start in test mode, so nothing leaves by accident.

- **From quote to payment**  
  Quotes and contracts as PDFs, deposits, subscriptions, and what is still owed. A client who pays is marked as converted, so you know how many of the people you contact become clients.

- **You control the spending**  
  Choose the model for each task, with a cap per month and per search. Without a key, the CRM still works.

## Modules

The core keeps clients, calls, emails, sales, accounts and settings. Everything else is a module you switch on in Settings:

| Module      | What it adds                                                            |
| ----------- | ----------------------------------------------------------------------- |
| Find        | Lead searches, on the web and in open databases                         |
| Assistant   | A chat with your own data, which prepares actions for you to accept     |
| Inbox       | Your received and sent email                                            |
| Documents   | A shared drive, with a folder for each client                           |
| Contracts   | A contract for each sale, and its payment schedule                      |
| Expenses    | What the business spends, month by month                                |
| Competitors | Who your clients already work with, and what they pay                   |
| Refusals    | Why people say no, and when to try again                                |
| Past calls  | Calls per day and per person                                            |
| Trades      | What to look for and note in one line of business: venues, restaurants… |

Need something else? [Describe it in the app](./docs/modules/builder.md). AI writes the module while you watch: a dashboard with charts, a spreadsheet, slides, a planning board, a block on each client. It’s real Vue code you can edit and publish. Each module runs in a closed frame and only reaches your data through [the core](./docs/modules/core.md), with the rights you accept.

You can also connect a web service written in any language as a [remote module](./docs/modules/remote.md), or [write your own](./docs/modules/quick-start.md):

```bash
pnpm module:new weather "Weather" "The weather where your clients are."
```

## Cloud and self-hosted

**The cloud version is not open yet.** Until then, self-hosting is the way to use Décroche, and it has every feature.

|           | Self-hosted               | Cloud (planned)          |
| --------- | ------------------------- | ------------------------ |
| Price     | Free                      | A monthly subscription   |
| Setup     | Docker, on your server    | Create an account        |
| Updates   | You run them              | Done for you             |
| Backups   | Made daily, yours to copy | Done for you             |
| AI        | Your own key              | Your own key             |
| Your data | On your server            | In a database of its own |

The subscription will pay for the work on the open source version.

## Getting started

### With Docker

You need Docker with Compose.

```bash
git clone https://github.com/mathysth/decroche.git
cd decroche
cp .env.example .env
```

Fill in three values in `.env`:

- `ADMIN_EMAIL`: your email address
- `ADMIN_PASSWORD`: 12 characters or more
- `DOCUMENTS_PASSWORD`: the output of `openssl rand -hex 24`

```bash
docker compose up -d
```

Open <http://localhost:4310> and sign in. Then add your [Claude](https://platform.claude.com) key, or your [OpenAI](https://platform.openai.com) one as well, in **Settings → Models and budget**. Keys are encrypted before they are stored.

To put it online, place an HTTPS proxy such as Caddy in front of port 4310, and set `ALLOWED_HOSTS` and `TRUST_PROXY` in `.env`.

### On your computer

You need Node 22.13 or later and pnpm.

```bash
pnpm install
pnpm build
pnpm start
```

Open <http://localhost:4310>. Your data is in `~/.decroche`.

### Just looking around?

Fill an empty instance with made-up clients:

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=your-password node scripts/demo.mjs
```

## Your data

Everything is in one SQLite file, with an automatic backup every day. Files your team adds are next to it, in the `files` folder, or in your S3 storage if you set one (Docker Compose does): copy them too, the automatic backup only holds the database. Décroche contacts the services you use (your AI provider, your mailbox, the lead sources you switch on) and nothing else: no tracking, no usage statistics.

You are responsible for how you contact people. Rules on cold calls and cold emails depend on the country: check yours before you start. Décroche keeps a “Do not contact” list, and respects it in every search and every sequence.

## How the code is organised

There is one program to run: **the app**. It has two halves, a server and the screens, and everything else in the repository helps it.

```mermaid
flowchart LR
  ui["Screens<br/><b>src/ui</b><br/>in your browser"] <--> server["Server<br/><b>src/server</b><br/>clients, emails, sales, AI"]
  server <--> db[("One SQLite file")]
  modules["Modules<br/><b>modules</b><br/>contracts, expenses, yours…"] <--> core["Core<br/><b>src/server/core</b><br/>what a module may do"]
  core <--> server
```

| Folder            | What it is                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/ui`          | **The screens**: what you see and click, in Vue                                                                  |
| `src/server`      | **The server**: keeps the data, sends emails, calls the AI, checks who may do what                               |
| `src/server/core` | **The core**: the list of actions a module can ask for, like `core.clients.list` or `core.mail.send`             |
| `src/shared`      | What the screens and the server both use: types, dates, amounts, translations                                    |
| `modules`         | **The modules**, one folder each. They only know the core, exactly like the ones you make in the app             |
| `src/modules`     | Three larger modules that need more than the core gives: Find, the Assistant, and the editor that builds modules |
| `src/sdk`         | The only door between those three and the rest of the app                                                        |
| `docs`            | The documentation, as plain text files                                                                           |
| `website`         | **The documentation website**: it displays `docs`. The app runs without it                                       |
| `scripts`         | Checks run before each change, and the made-up clients                                                           |

For example, when you log a call: a screen in `src/ui` sends it to a route in `src/server/routes`, a service applies the rules and writes it to SQLite, then the modules that listen for calls are told.

### What it is built with, and why there is no big framework

TypeScript everywhere. [Express](https://expressjs.com) answers requests, [Vue](https://vuejs.org) draws the screens, [Zod](https://zod.dev) checks what comes in, SQLite is the one included in Node, and DuckDB reads the open databases. Emails, PDFs and the code editor rely on known libraries too: the list is in [package.json](./package.json).

There is no NestJS, Nuxt or ORM, on purpose:

- **It is one small program.** One process, one database file, no queue server, no second service. NestJS helps large teams keep many services in order; here it would mostly add layers to read before reaching the code that does the work.
- **Modules come first, and no framework has them.** They are switched on without a restart, some are written by AI, and each must be kept away from what it was not given. That part, the core, had to be written for Décroche.
- **Less to install, less to update.** You host it yourself, so it has to start with one command and keep working for years.

What we wrote ourselves is the core, the module system, the database migrations and the translations. [How a module works](./docs/modules/anatomy.md) and [the technical reference](./docs/reference.md) explain them.

## Contributing

Bug reports, translations and modules are welcome. Start with [CONTRIBUTING.md](./CONTRIBUTING.md). For a security problem, follow [SECURITY.md](./SECURITY.md) instead of opening an issue.

## Licence

Décroche is under the [GNU AGPL v3](./LICENSE.md) or later. You can use it, change it and host it for free. If you offer a modified version to others, over a network included, you must share its code under the same licence.
