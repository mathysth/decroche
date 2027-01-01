# Technical reference

Every feature in detail. To install and run Décroche, see the [README](../README.md). To write a module, see the
[module guide](modules/index.md).

## Models and providers

Claude is still the default provider for every task. With `OPENAI_API_KEY`, **Settings, Models and budget** lets you
choose Claude or OpenAI, and the model identifier, for each task (extraction, writing, plan, discovery, verification).
OpenAI identifiers and prices (checked on 19/12/2026) are in `src/server/services/budget/pricing.ts`. An unknown model
is counted at the highest price of its provider. A search keeps the models chosen when it was created.

On the OpenAI side, the tool uses the Responses API: structured outputs with a strict JSON schema. The client search
uses the built-in `web_search` tool ($10 per 1,000 calls, search content billed as input tokens) and ends with a strict
`submit_*` function tool. Each call is saved in `claude_usage` with its `provider` column. The monthly budget and the
cap of a search count both providers.

## Accounts

Each person signs in with their email and password (the sign-in page of the tool). There are two roles:

- **Administrator**: everything, plus **Settings, Team** (create an account with a password you choose or a generated
  one shown only once, change the role, deactivate, reset the password) and the other shared settings. The
  administrator sees all clients, filters them by **Looked after by**, and hands them over one by one or in bulk
  (select them in the list).
- **Salesperson**: only the clients handed to them (list, conversation, calls, texts, sends, counters) and only **their
  own searches**. The server checks this in every route: a client or a search of another account returns 404.

A client that was imported, kept from a search or added by hand goes to the account that did it. Searches belong to
their creator (the admin sees them all). Calls, events, approved sends and edited texts remember their author. What the
tool does on its own (automatic sending, reading mailboxes) has no author. Each account changes its own password in
**My account**.

**First administrator.** At startup, if the database has no account:

1. `ADMIN_EMAIL` + `ADMIN_PASSWORD` (at least 12 characters) create the first admin;
2. otherwise, on your own computer, the sign-in page offers to create the first admin; online, the server refuses to
   start.

Everything that existed before accounts (clients, calls, journal, approvals, searches) is given to this first admin.
Once there are accounts in the database, these secrets are ignored (you can remove them). No default account is hard
coded.

**Security.** Passwords are hashed with scrypt (N = 2^15, one salt per account, constant time comparison). Session: a
random 32 byte token in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` behind HTTPS (`TRUST_PROXY=true` or production,
name `__Host-decroche_session`). Only its SHA-256 hash is in the database. It lasts 30 days and is extended at each
visit (at most one write per hour). Sign-out, deactivation and a new password close the sessions concerned. Sign-in: 10
failed attempts in 15 minutes block the IP address, and 10 block the targeted email. An unknown email gets the same
response in the same time. CSRF: every request that changes something must carry the `X-Decroche: 1` header (another
site cannot send it without CORS permission, which is never given) and, if the browser sends one, an `Origin` header
whose host is in `ALLOWED_HOSTS`. The interface (static files) is served without a session but only shows the sign-in
page. No data leaves the API without an account. Restoring a backup made before accounts creates the first admin again
from the secrets. Restoring closes the open sessions.

## Usage

The menu is made of spaces: **Prospecting**, **Sales**, and others when there are enough modules. Each one holds the
pages of a topic: Clients (`/clients`), Calendar (`/agenda`), Find (`/find`), Sales (`/sales`)… **Everything** (`/all`)
has them all, and **Settings** (`/settings`) is separate. The pencil in the menu (`/menu`) lets you create your own
spaces and put what you want in them. ⌘K searches everywhere. Old addresses (`/prospects`, `/today`, `/outbox`…) lead
to the right place (`src/ui/router.ts`).

1. **Add clients**: a search in Find, a CSV file or a pasted list (`/find/import`: name, website, email, phone, city
   and notes columns are recognised on their own, separator `,` or `;`), or "Add a client" by pasting what you have, an
   email signature for example. Duplicates (same website, email or phone) and "Do not contact" entries are skipped and
   listed.
2. **Read their website** (automatic after adding, two at a time): home page then up to 8 useful pages (prices, rooms,
   contact, legal notice…), 40,000 characters at most, never targeting a private address.
3. **The record** (`/clients/ID/record`): Claude Haiku extracts the type, name, description, address, contacts, SIRET
   (French company number), rooms, prices (the displayed prices with tax, sent as the amount the venue wants), opening
   hours and photos. Nothing is made up: what is missing is listed. The SIRET is checked on the public French API
   Recherche d'entreprises (official name, NAF activity code, active or closed, differences reported). You can fix
   everything by hand, and fill it in by hand if the website cannot be read.
4. **The client inbox**: one list (To do, Calls, Emails, New ones, All, or your own lists) and one conversation per
   client, with everything that happened, what is planned and what you need to write. The search understands a sentence
   (`src/ui/clients/ask.ts`): "interested with a website to call back", "no news for 10 days", "call back Alma Monday
   at 10". The same clients can also be shown by steps (drag and drop) or as a table.
5. **Call**: the green button dials the number (`tel:`) and opens the call follow-up under the conversation: outcome
   (keys `1` to `5`), note, next date. No answer: a new try in 2 days. A client can be interested, to call back **and**
   waiting for an email at the same time. "Call them all" moves from one client to the next. Every action can be
   undone. The **Calendar** gathers what is due today, late and in the coming days: meetings, calls, emails. You enter
   a meeting by hand (date, Google Meet link or address, with whom). Nothing is connected to an external calendar.
   "Link sent" is ticked apart from the step: interested or not, a client has received the link or not, and you can
   combine both filters. Each number and each address can carry the name of the person it belongs to.
6. **Write** (model of the "Writing for you" task): a call script with objections, then four emails: after the call,
   follow-up 1 (day 3), follow-up 2 (day 7), last message (day 14). Delays are counted from the email after the call
   and can be changed in **Settings, Automatic sending**. Three versions of each email, written in a single call:
   short, warm, focused on one benefit for the venue. You edit, then send from your own mail app (`mailto:`) or copy,
   and say it has gone. Or you let all four go out (see "Sending emails"). You can also write a custom message. Any
   reply stops the follow-ups. A first email sent by hand starts nothing: the "Automatic follow-ups" switch on the
   client page turns them on and off, client by client.
7. **What you sell them**: products and their fields to fill in (a website link, for example) are created in
   **Settings, What you sell**. Every product and field can then be searched, filled in or empty (`/clients?f=…`),
   without adding any code. The sales, quotes and payments of a client are in `/clients/ID/sales`, all of them in
   Sales.
8. **Do not contact**: their email, domain, phone (E.164) and SIRET join the list, their step changes, and each module
   can put away what it had prepared. The list is checked at import, before writing, before creating a page and before
   any send.

## The core and modules made in the app

Everything the application can do has a name in `src/server/core/methods.ts` ([list](modules/core.md)). A module made
in the application only has that: its pages run in `/module-frame.html`, an isolated page without a session, and its
`server.js` in a separate small engine (`builder/server/runtime.ts`). The guide is in [builder.md](modules/builder.md).

Under `/api/modules/builder`:

| Route                                      | For                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| `GET /live/:id`                            | the code of a live module                                                        |
| `POST /live/:id/call`                      | `{ method, input }`: calls the core through it, with your rights                 |
| `GET /events`                              | what is happening, as a stream (SSE)                                             |
| `GET\|POST /apps`, `POST /apps/import`     | the modules made here; create one (administrators, like everything that follows) |
| `GET\|DELETE /apps/:id`, `GET …/export`    | the draft, its file                                                              |
| `PUT /apps/:id/files`                      | `{ files, revision }`: refused if someone saved in the meantime                  |
| `POST /apps/:id/ask`                       | `{ request, repair, language }`: the AI writes, as a stream                      |
| `POST /apps/:id/turns/:turn/undo`          | goes back to before that answer                                                  |
| `POST /apps/:id/grant`                     | accepts what the draft asks for                                                  |
| `PUT /apps/:id/secrets/:name`              | `{ value }`: can never be read back                                              |
| `POST /apps/:id/publish`                   | `{ revision, note, accept }`                                                     |
| `PUT /apps/:id/enabled`                    | `{ enabled }`                                                                    |
| `GET /apps/:id/versions`, `…/logs`         | its versions, its log                                                            |
| `POST /apps/:id/versions/:version/restore` | puts a version back into the draft                                               |

A proxy in front of the application (Caddy, nginx) must pass the headers of `/module-frame.html` unchanged: it is the
only page the application is allowed to frame.

## Finding clients from a prompt

The **Find** page, modelled on Exa Websets:

1. **Prompt** ("Rehearsal studios in Lyon with at least 2 rooms") and target (25 by default). Claude
   (`DISCOVERY_MODEL`) prepares a **plan**: type (studio, venue, both), area, 3 to 6 **verifiable criteria**,
   **columns** to fill in (always: website, phone, email, Instagram, city, Google Maps; by default also: estimated
   number of rooms, current booking tool, Google reviews) and varied queries (directories included). You can edit
   everything before you start. The estimated cost is shown.
2. **Discovery** (background task, one search at a time, next to the website reading queue): Claude searches the web
   (`web_search`, `web_fetch`) and returns a batch of candidates. A candidate that was not seen on any page it read is
   dropped, and so are duplicates (domain, phone, name + city).
3. **Verification** of each candidate (`DISCOVERY_VERIFY_MODEL`, three at a time): yes / no / uncertain for each
   criterion, with proof and sources, contact details, columns, a 0–100 score and the reason. **Only data whose source
   page was really read during the call is kept.** Other sources are removed.
4. Candidates already among the clients or in "Do not contact" are marked `duplicate` / `blocked` and are not checked
   (nor paid for). Rounds go on until the target is reached (new candidates, checked, with no criterion contradicted),
   two rounds bring nothing new, or the search cap or monthly budget is hit (status `stopped_budget`).
5. **Automatic qualification**, after each verification, with no extra call to Claude:
   - three **mandatory criteria** added to every search, checked with proof like the others: the business is active,
     it is the right kind of client (described by the modules), and it is in the requested area;
   - **reachable website** (a real GET request through the protected fetcher, redirects followed, status and final
     address);
   - **company** (France): SIRET read in the legal notice, otherwise name + city (or trade name) on the API Recherche
     d'entreprises; official name, NAF code, active or closed (closed = not qualified);
   - **phone** converted to E.164 and plausible for the country; **email** well formed and a domain with an MX record
     (`dns.resolveMx`, 3 s). An invalid contact is never shown as good nor copied into the record;
   - **origin**: the web search query and pages where the candidate appeared, pages read during verification;
   - status **qualified** (mandatory criteria are yes, no criterion contradicted, no blocking signal, score ≥
     threshold, 60 by default, set in Settings, Sources), **to check** or **not qualified** (criterion contradicted, off
     target, company closed, website unreachable with no other proof), with the reasons. Rules are in
     `src/modules/find/server/qualification/rules.ts`, checks in `checks.ts`. The target of a search counts the qualified
     ones.
6. **Sorting**: one candidate at a time, with what was checked and the proof (`G` to keep, `E` to reject), or all of
   them in a table. A kept candidate becomes a client "to call" (source `search: <prompt>`, notes with score and
   columns) and the reading of its website starts. "Find more" runs the same search again, leaving out what was already
   found.

Neutral prompts are in `src/modules/find/server/search/`, replaced by those of an enabled module (`ai.prompts`). Pure
logic is in `logic.ts` (tested), the web tool loop in `src/server/services/ai/web-agent.ts`.

**Cost** (public prices of December 2026: Opus 5.5 $4 / $20 per million tokens, Sonnet 5.5 $2 / $10, web search $10 per
1,000, page reading free apart from tokens): one discovery round ≈ €0.35, one verification ≈ €0.08. For 25 qualified
clients (≈ 50 candidates checked, half of them qualified), about €3 to €7 depending on the websites, hence the default
cap of €5 per search. Real costs (tokens + web searches) are saved in `claude_usage` (columns `search_id`,
`web_search_requests`) and added up on the search. With `DISCOVERY_VERIFY_MODEL=claude-haiku-5-5`, verification costs
about 4 times less (mostly web searches).

### Search API (for the interface)

All routes are under `/api`, in JSON, with the `X-Decroche: 1` header for those that change something. Exact types are
in `src/modules/find/shared/types.ts` (`DiscoverySearchSummary`, `DiscoverySearchDetail`, `DiscoveryItem`,
`DiscoveryPlan`…). Errors: `{ message }` in English, 400 (data), 402 (monthly budget), 404, 409 (search already
running), 502 (Claude).

| Method and route                         | Body                                                 | Response                      |
| ---------------------------------------- | ---------------------------------------------------- | ----------------------------- |
| `GET /modules/find/searches`             |                                                      | `DiscoverySearchSummary[]`    |
| `POST /modules/find/plan`                | `{ prompt, targetCount?, models? }` (see below)      | `DiscoverySearchDetail` (201) |
| `GET /modules/find/searches/:id`         |                                                      | `DiscoverySearchDetail`       |
| `PATCH /modules/find/searches/:id`       | `{ plan: DiscoveryPlan, targetCount }`               | `DiscoverySearchDetail`       |
| `POST /modules/find/searches/:id/run`    | `{}`: starts (or restarts) the search                | `DiscoverySearchDetail`       |
| `POST /modules/find/searches/:id/more`   | `{ count? }`: "Find more" (10 by default)            | `DiscoverySearchDetail`       |
| `POST /modules/find/searches/:id/stop`   | `{}`: clean stop after the calls in progress         | `DiscoverySearchDetail`       |
| `PUT /modules/find/searches/:id/cap`     | `{ maxUsd }`: own cap, `null` = the default          | `DiscoverySearchDetail`       |
| `DELETE /modules/find/searches/:id`      |                                                      | 204                           |
| `POST /modules/find/searches/:id/replay` | `{}`: replays it with the other provider, to be run  | `DiscoverySearchDetail` (201) |
| `GET /modules/find/benchmark`            | Claude or OpenAI? (read only)                        | `DiscoveryBenchmarkResponse`  |
| `POST /modules/find/items/accept`        | `{ ids: number[] }`                                  | `DiscoveryAcceptReport`       |
| `POST /modules/find/items/status`        | `{ ids: number[], status: 'rejected' \| 'pending' }` | `{ changed }`                 |
| `POST /modules/find/items/recheck`       | `{ ids: number[] }` (100 at most): free checks       | `{ checked }`                 |

Statuses of a search: `draft` (plan to check), `queued`, `running`, `done`, `stopped`, `stopped_budget`, `interrupted`
(server stopped during the search: running it again resumes it), `error`. `progress` gives the current step in plain
words. The interface calls `GET /modules/find/searches/:id` every 3 s while the search is running.

Candidate: `status` (`pending`, `accepted`, `rejected`, `duplicate`, `blocked`, with `statusReason`), `verifyState`
(`queued`, `running`, `done`, `error`), `criteria[i]` aligned with `plan.criteria[i]`, `enrichments[key]` aligned with
`plan.enrichments[].key`, `contactSources` (source page of each contact detail), `leadId` once kept. Since
qualification: `mandatory[i]` aligned with `mandatoryCriteria[i]` of the detail, `checks` (website, company, phone,
email), `qualification` (`{ status, reasons }`, null until the verification is done), `foundVia`
(`{ query, sources, round }`), `pagesRead`, `siret`. The detail adds `mandatoryCriteria`, `qualificationThreshold`,
`queriesRun` and `rounds`, plus the counters `qualified`, `toReview` and `notQualified`.

Comparing Claude and OpenAI: `targetCount` goes from 1 to 100 (25 by default). `models` is `settings` (the models set
per task, by default), `claude` or `openai` for the plan, discovery and verification of this search only (the model set
for the task if it belongs to this provider, otherwise the recommended model; `openai` is refused without
`OPENAI_API_KEY`). `replay` creates a `draft` search with the same request, target, cap, sources and plan, without
calling the planner again. `replayOf` links it to the original (`replayOfSearch` and `replays` in the detail).
`benchmark` only counts finished or stopped searches (`done`, `stopped`, `stopped_budget`) and gives the number of
running searches. It is shown in Settings, Sources, "Claude or OpenAI?".

### Interface

Vue 3, no component library. One folder per place: `src/ui/{clients,sales,settings,brand}`, each with its addresses
(`routes.ts`) and its pages. Navigation is in `App.vue` and `layout/`. Shared pieces are in `components/ui/`,
`feedback.ts` and `format.ts`. Design decisions and templates: `docs/design-notes.md`.

Texts: the English text is the key (`tr('…')`, `src/shared/i18n.ts`), the French is in `src/ui/locales/fr/`, one file
per place. The messages of the server are in `locales/fr-server.ts`. `pnpm i18n:check` lists what is missing.

- `LeadSummary` carries `activity` (studio or venue, from the record), `source`, `lastCallAt` (last call),
  `lastContactAt` (last exchange) and `fitScore` (best score of a search candidate kept for this client).
- `GET /summary/usage` → `UsageMonth[]`: Claude cost, calls and web searches per month (last 12 months), for Settings,
  Models and budget.

### Free data sources

Claude's web search is no longer the only source of candidates. Before each round, the search draws from a **pool of
free candidates**. Claude only searches the web to complete it ("AI web search" box). Claude is still the judge:
verification and qualification are unchanged.

| Source                                   | Access                                                                         | Coverage                                                                                                                              | Licence                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Sirene** (API Recherche d'entreprises) | no key, 7 requests/s at most (we make 3)                                       | France, active establishments by NAF code and département                                                                             | Licence Ouverte 2.0                                      |
| **OpenStreetMap** (Overpass)             | no key, 3 instances tried in order                                             | worldwide, `amenity=studio` + `studio=audio…`, `amenity=music_venue`, `events_venue`, `conference_centre`, `nightclub`, `arts_centre` | ODbL 1.0                                                 |
| **Overture Maps Places**                 | public GeoParquet read with DuckDB; latest release found in the STAC catalogue | worldwide, `taxonomy.primary` categories                                                                                              | CDLA Permissive 2.0 / Apache 2.0 depending on the source |
| **Foursquare OS Places**                 | `FSQ_HF_TOKEN` (Hugging Face token, terms accepted on the dataset page)        | worldwide                                                                                                                             | Apache 2.0                                               |
| **Google Places (New)**                  | `GOOGLE_PLACES_API_KEY`; enrichment only (phone, website, closed)              | worldwide                                                                                                                             | Google terms                                             |

- **Area**: the area of the plan (or the one typed in "Sources" of the plan) is geocoded with Nominatim (1 request/s,
  User-Agent `Decroche`, kept 90 days). Départements (French counties) are worked out for Sirene. Beyond 2.5° on a side
  (adjustable), OSM, Overture and Foursquare are not queried.
- **Our database**: each record received is saved (`source_records`, with its licence). Responses are reused for 14
  days (`source_queries`, adjustable).
- **Merging**: same SIRET, same website (`siteKey`) or same E.164 phone within 5 km, or a similar name very close
  (`merge.ts`). One establishment = one candidate, with the source of each piece of data (`fieldSources`) and its
  records (`origins`). Then it is compared with the candidates of all searches, the clients (SIRET, website, phone,
  name + city) and "Do not contact".
- **Free pre-filter** before any paid verification: closed according to a source, outside the area, wrong type, radio
  or television studio, Overture confidence too low. The remaining candidates are added in score order (several
  sources, website, phone, SIRET).
- **Google**: one Text Search request for each added candidate that has no phone or no website. Phone and website are
  "Enterprise" fields (free quota of 1,000/month). Each request is reserved in `api_quota` before it is sent, under a
  cap of 800 by default (900 at most): being billed is impossible.
- **After verification**, open data that Claude could not source is kept, with the record as the source.
- **Place types**: in Settings, Sources, you tick types ("Rehearsal studios", "Concert halls", "Bars and live music
  cafés"…). Each one matches NAF rev. 2 codes, OSM tags and Overture and Foursquare categories (`PLACE_KIND_CATALOG` in
  `src/modules/find/server/sources/config.ts`). `effectiveSourcesConfig` adds the codes, tags and categories typed by
  hand (advanced settings). An old configuration is converted when read (`migrateLegacyConfig`). The API still refuses
  NAF 2025 codes as a filter (it already returns `activite_principale_naf25`).
- **Open sources on an existing search**: without checking or paying anything, you fill its pool. Candidates already
  there gain their sources, new ones wait until the next time you ask to "Find more".

Routes: `GET|PUT /modules/find/sources/settings` (`{ config }`, `null` for the default values),
`GET|PUT /modules/find/sources/searches/:id` (`{ sources, areaQuery }`),
`POST /modules/find/sources/searches/:id/area`, `POST /modules/find/sources/searches/:id/open-data` (open sources right
away, without verification → `{ summary, sources }`), `GET /modules/find/sources/overview` ("Sources" page: state of
each connector, candidates found by each, Google quota, AI spend of the month; read only). The code is in
`src/modules/find/server/sources/`.

The review of a candidate gives each contact detail to its connector (`src/modules/find/ui/triage/attribution.ts`):
`fieldSources` for data taken from an open source, `contactSources` for the page cited by the AI web search. With no
recorded trace, it shows "source not recorded" rather than guessing.

### Settings (`/api/settings`)

The dollar is the reference currency, as in the Anthropic console: costs (`claude_usage.cost_usd`,
`discovery_searches.cost_usd`) and budgets are stored in dollars. Amounts are shown in dollars by default, or in euros
with the rate of the `usdToEur` setting (`displayCurrency: 'EUR'`). Each search can have its own cap
(`discovery_searches.max_usd`, editable on its page at any time, even while it is running; `null` = default cap). Old
settings in euros are converted by migration 5.

The monthly budget, the default cap of a search, the currency and the rate are changed in **Settings, Models and
budget** (`settings` table). The `.env` variables only give the initial value. Budget checks read the database at each
call: no restart needed.

- `GET /settings` → `SettingsResponse`: `{ values, defaults, stored }` (effective values, initial values, saved
  settings).
- `PUT /settings` → `{ monthlyBudgetUsd?, discoveryMaxUsdPerSearch?, usdToEur?, qualificationThreshold?,
displayCurrency? }` (a value, or `null` to go back to the initial value). Limits: budget $0–100,000, cap
  $0.10–1,000, rate 0.1–10, threshold integer 0–100 (60 by default), currency `USD` or `EUR`. Response:
  `SettingsResponse`. Follow-up delays: `followUpDays1`, `followUpDays2`, `lastMessageDays`, integers of 1–90 days
  after the email after the call, strictly increasing (3, 7 and 14 by default).

## Sending emails

Décroche sends emails from real mailboxes, Hostinger or Google Workspace (Inboxkit), with no third-party sequencer,
and reads these mailboxes for replies, "stop" messages and bounces. There are two ways to send:

- **by hand**: "Send" in the conversation, right away, even in test mode and outside sending hours;
- **as a sequence**: four emails that go out on their own, described below.

**Getting started**:

1. Nothing to prepare: the key that protects the passwords is created on the first launch, in
   `DATA_DIR/encryption.key` (or given by `ENCRYPTION_KEY`). Keep a copy: if it changes, you must enter the passwords
   again. It is not in the backups.
2. Settings, "Sending mailboxes": add each mailbox (address, sign-in address if it is an alias, displayed name, app
   password given by Inboxkit for Google, mailbox password for Hostinger). The password is encrypted with AES-256-GCM
   in the database. It is never sent back to the interface nor written in the logs.
3. Test the mailbox with "Test" (SMTP and IMAP, addresses per provider in `src/shared/outbox.ts`), then send yourself a
   test email.
4. **Test mode** is on by default for sequences: everything happens (queue, time slots, log) but nothing goes out. Turn
   it off when all is ready. A sequence keeps the mode it had when it was approved.

**Reading your mailbox** (Inbox module, `/m/inbox`): a mailbox belongs to the person who adds it
(`mailboxes.owner_user_id`), and so do its aliases. Only that person can read it, even against another administrator.
Mailboxes from before version 54 go to the first administrator. Messages are read from the host when you open them:
nothing is copied into the database, and the assistant has no access. An opened message is marked as read in the
mailbox. An attachment can be viewed in place (PDF, image, text; `pdfjs-dist` is only loaded at that moment). The HTML
of a message is cleaned, then shown in a frame without scripts, with web images hidden until you ask for them. Once
asked for, they show in all messages from that person (`mail_images`). Received messages of the same thread
(`Message-ID`, `References`) make a single line. Under an open message come the rest of the thread, received and sent,
then the other exchanges with that person. A reply to a client goes through their conversation; to anyone else,
directly. "Write" (`/m/inbox/new`) follows the same rule, with a single draft kept in the browser. "Link to a client"
(`services/outbox/attach.ts`) puts a received message in the conversation of a known client, adds the address to their
record (except "no-reply": the reply-to address, otherwise none) and stops their automatic sequence. "Sent" reads the
folder of the host and says whether each email sent by Décroche was opened (found by its `Message-ID`), with the log of
its opens (`sent_email_opens`) and an opened / not opened filter. "Not sent" gathers the drafts of this browser and the
automatic emails to approve, scheduled or refused.

**Journey** of a client (set in their conversation, when you write, and by default on a search or an import): "Call
first" (the sequence follows a positive call) or "Email first" (the sequence goes out first; with no reply a few days
after the last message, the client comes back in "To do").

**The queue** (`/settings/outbox`): "Let Décroche send all four" from the conversation (the four emails must be
written). Each first email waits for an approval, one by one or all at once. Then email 1 and the follow-ups go out on
their own until a reply, a bounce, a "stop", "Do not contact" or a manual stop. The text is read again at sending time:
a change made before it leaves is taken into account.

**Sending rules** (editable): 20 emails per day and per mailbox, warm-up of 5, 8, 11, 14, 17, 20 over the first working
days; working days only (public holidays not excluded), 9:00–17:30 Paris time; random times, at least 4 minutes between
two sends from one mailbox; clients spread to the least busy mailbox; follow-ups from the same mailbox, in the same
thread (`Re:`, `In-Reply-To`, `References`). Just before each send, "Do not contact" and the status of the client are
checked again. A general pause is possible. One pass every 60 s. A failed send is retried 3 times, 15 minutes apart. A
send interrupted by a restart is marked as failed (never sent again on its own).

**Format**: text + HTML (the GIF in the email after the call), resume link, one open pixel, no link tracking, a
`List-Unsubscribe: <mailto:mailbox?subject=unsubscribe>` header and the line "Not interested? Reply "stop" and I won't
write again.".

**Opens**: every email sent by Décroche carries a one pixel image, `GET /i/:token.gif`, loaded without being signed in.
Its address comes from `ALLOWED_HOSTS`. Without a domain name, there is no pixel. The conversation, the list, the
calendar, the "Emails received" filter and the "Emails" tab say who opened and who never opened. An image loaded by a
machine (Apple Mail, antivirus, less than 10 seconds after sending) counts as "maybe opened". A client who blocks
images stays "not opened yet". A message to several addresses carries a single pixel. "Know if they open it", ticked by
default, can be unticked for one email (`track: false`) or for a whole automatic sequence: it then goes without a pixel
and appears in no open count. The test email of a mailbox is tracked too, and the mailbox page says when it is opened.
The copy stored in "Sent" has no pixel, and nothing is counted after a reply. An email opened in your own mail app is
not tracked.

**Reading mailboxes** every 5 minutes (INBOX, without marking anything as read, from the last UID read): a reply stops
the sends and puts the client at the top of "To do". A "stop" or a permanent bounce puts them in "Do not contact".
Automatic replies (out of office) are noted without stopping anything. Every send, reply, bounce and stop can be read
in the conversation.

| Method and route                            | Body                                                                  | Response               |
| ------------------------------------------- | --------------------------------------------------------------------- | ---------------------- |
| `GET /api/outbox`                           |                                                                       | `OutboxResponse`       |
| `PUT /api/outbox/settings`                  | partial settings (`SendingSettings`)                                  | `OutboxResponse`       |
| `POST /api/leads/:id/messages/send`         | `{ subject, body, mailboxId, to?, track? }`: sends now                | `LeadDetail`           |
| `POST /api/outbox/enqueue`                  | `{ ids }`: puts clients in the queue                                  | `OutboxReport`         |
| `POST /api/outbox/approve`                  | `{ ids }`: approves first emails                                      | `OutboxReport`         |
| `POST /api/outbox/emails/:id/cancel`        |                                                                       | `OutboxResponse`       |
| `POST /api/outbox/emails/:id/retry`         |                                                                       | `OutboxResponse`       |
| `POST /api/outbox/sequences/:id/stop`       |                                                                       | `LeadDetail`           |
| `PUT /api/outbox/sequences/:id/tracking`    | `{ track }`: track opens of the next ones                             | `LeadDetail`           |
| `POST /api/outbox/leads/:id/reply-handled`  |                                                                       | `LeadDetail`           |
| `POST /api/outbox/poll`                     | reads the mailboxes right away                                        | `PollReport`           |
| `POST /api/outbox/mailboxes`                | `{ provider?, address, login?, displayName, appPassword, dailyCap? }` | `OutboxResponse` (201) |
| `PATCH /api/outbox/mailboxes/:id`           | `{ displayName?, appPassword?, dailyCap?, active?, signature? }`      | `OutboxResponse`       |
| `DELETE /api/outbox/mailboxes/:id`          | stops the sequences of the mailbox                                    | `OutboxResponse`       |
| `GET /api/outbox/signatures/:id`            | HTML signature, for the preview                                       | `MailboxSignature`     |
| `POST /api/outbox/mailboxes/:id/test`       | SMTP and IMAP connection                                              | `MailboxTestResult`    |
| `POST /api/outbox/mailboxes/:id/test-email` | `{ to }` (never the address of a client)                              | `{ messageId }`        |
| `GET /api/outbox/mailboxes/:id/test-email`  | `?message=<messageId>`                                                | `EmailOpens`           |

Also: `PUT /api/modules/find/searches/:id/journey` (`{ journey }`), `journey` on `PATCH /api/leads/:id` and on the
import routes. The code is in `src/server/services/outbox/` (database migration 13).

## Backups and exports

- Automatic backup at startup then every 24 h in `DATA_DIR/backups/` (a consistent `VACUUM INTO` copy). The 14 most
  recent of each kind are kept: automatic, manual, before a restore.
- **Settings, Backups and export**: export the SQLite database, the clients as CSV, the "do not contact" list as CSV,
  download a backup, restore a database (it is checked, and the current database is backed up just before).
- Files uploaded into modules (Documents…) **are not in these backups**: the database only keeps their name and key.
  Their content is in `DATA_DIR/files`, or in the `DOCUMENTS_S3_*` bucket if it is set. With Docker, `DATA_DIR` is the
  `/data` volume, and the bucket is the `documents` volume: both stay when you update the application.
- Connecting or removing S3 moves nothing: each file stays readable where it was uploaded, as long as that storage
  exists.
- Regularly copy `backups` and `files` (or the bucket) somewhere other than the server. A restored database finds the
  files that are still there. A file deleted since then stays in the list and says it is no longer in storage.

## Costs

Every call to Claude is recorded (tokens, estimated cost in dollars, per client and per month). Rough figures at the
public prices of December 2026: extraction with Haiku 5.5 ≈ 12,000 input tokens and 2,000 output tokens, about €0.002
per website; writing with Sonnet 5.5 ≈ 3,000 input tokens and 3,000 output tokens (thinking included), about €0.03 to
€0.05 per client. Beyond the monthly budget (set in Settings, "Models and budget"), every new call is refused with a
clear message. Prices are in `src/server/services/budget/pricing.ts` (an unknown model is counted at the highest
price).
