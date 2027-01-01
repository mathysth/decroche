# Décroche: the brand and the interface rules

Décroche is the brand of this CRM, a tool for finding clients. The brand belongs to the tool. Décroche is open source,
and other people use it.

The living brand guide, with its pictures and tryouts, is the `/brand` page of the application (`src/ui/brand/guide/`).
This file says how to use it in the code.

## 1. The brand

**The idea.** In French, "décrocher" means picking up the phone. It also means landing what you were after. To find
clients you need both, in that order. Everything comes from this word: a handset you lift, a cord you follow, and green
when you can call. Slogan: « Au bout du fil, un client. » (At the end of the line, a client.)

**The mark.** An "e" and a handset. Resting, it is a telephone. Lifted, it is the accent of the "é". Everything comes
from the paths in `brand/word.ts`.

| Component             | Where                          | Note                                                            |
| --------------------- | ------------------------------ | --------------------------------------------------------------- |
| `brand/BrandWord.vue` | sign-in, brand guide           | `up` lifted or resting, `ringing` rings, `still` for SVG export |
| `brand/BrandMark.vue` | navigation, icon, empty states | same settings, `size` in pixels, never below 24                 |
| `brand/Handset.vue`   | call buttons, past calls       | handset alone, thicker; `down`: nobody answered                 |
| `brand/Face.vue`      | round photo of a client        | the initial when there is no photo                              |
| `public/app-icon-*`   | home screen of a phone         | the mark on green; `maskable` has more margin, Android crops it |

**The colours.** Six, and each one says only one thing.

| Name   | Value     | Token                 | What it says                                                            |
| ------ | --------- | --------------------- | ----------------------------------------------------------------------- |
| Green  | `#3ED052` | `--call`              | You can call. One green button per screen, never an accent or a success |
| Forest | `#0A3314` | `--on-call`           | Text on green. White on green cannot be read (2 to 1)                   |
| Ink    | `#12241A` | `--text`, `--primary` | Text, the primary button                                                |
| Mist   | `#F1F5F2` | `--sunken`            | What we receive, fields, blocks                                         |
| Mint   | `#DCF6DF` | `--sent`              | What we send                                                            |
| Brick  | `#C4351C` | `--danger`            | Overdue, or cannot be undone                                            |

A chart takes its colours from `--chart-1` to `--chart-7`, in this order, and `--chart-rest` for "Others". They stay
distinct for a colour-blind person. They are only for series, never for text or a button.

Everything else is white. A status is a coloured dot before its name, never a solid fill. A client can have several: all
are shown, the main one first.

Text must have a contrast of 4.5 to 1. A line or an icon that has a use needs 3 to 1. `--muted` works on every light
background. `--line-control` draws the things you handle (checkbox, switch). `--line`, `--line-soft` and `--line-strong`
only separate. Brick becomes `--danger-strong` on its light background and `--danger-bright` on Ink.

**The type.** Onest, the only family, hosted by us. A name in 650, a number in 600, a button in 550, a label in 500,
text in 400. Its figures are all different: a number reads at a glance.

**The cord.** The brand pictures are places drawn with one single telephone cord, green on green. They live in the brand
guide, on the sign-in page and in what leaves the application. Never in a work page.

**The voice.** We write the way we talk on the phone. We speak to the reader as "you" ("tu" in French), we say what is
happening, we do not apologise.

| No                                            | Yes                                                    |
| --------------------------------------------- | ------------------------------------------------------ |
| You have 1 overdue task.                      | Hélène has been waiting for your call since yesterday. |
| No results match your query.                  | Nobody with those words. Drop the city?                |
| Operation completed successfully.             | Noted. Next one.                                       |
| Error while saving.                           | Not saved: the server isn’t answering. Try again.      |
| Are you sure you want to delete this element? | Delete Péniche Alma? Its calls and emails go with it.  |

## 2. The interface

**The brand is loud outside, quiet inside.** In the application only white, Ink and one green button are left. Nothing
should get in the way of someone who makes calls all day.

1. **Spaces, not twenty pages.** Prospecting, Sales, then Follow-up and Insights when there is enough to fill them: a new
   feature goes into one of them, never into one more column. The team, then each person, creates their own spaces and
   puts what they want in them. "Everything" keeps the rest. Next to them, the assistant answers about anything and
   prepares actions: as a page, or on the right of any page with ⌘J. It changes nothing without a click.
2. **A list on the left, content on the right.** On a phone, one then the other, with a way back.
3. **Say the next thing to do, and do it right there.** No page to open for a one-gesture action.
4. **What is needed shows, the rest opens.** A rare setting is behind "More settings" or a menu, never removed. A piece
   of information is written in one place only.
5. **One primary button per view** (`.btn.primary`), with a verb that says what will happen. The toast repeats that verb:
   "Keep", then "Kept".
6. **No block inside a block.** A `.card` or a `.cells` on a white background, bare tables, space to separate.
7. **Undo rather than confirm** when you can go back. Only confirm what cannot be undone or what costs money.
8. **Motion answers a gesture** and shows what changed. No animated entrance on load.

Do not use: labels in capitals, text in two colours in a title, "A · B · C", "WORD — fragment", a "→" arrow in a button,
gradients, shadows under a block, monospace fonts, emoji, an icon in a coloured circle above a title, badges everywhere,
big number cards as decoration.

### Layouts

| Layout                     | Use                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layout/MainNav.vue`       | The menu: the spaces, and the pages of the open one. Below 1240 px, they open on top of the page                                                                      |
| `layout/SplitView.vue`     | List on the left (`#side`), content on the right. `open`: the content covers the screen on a phone                                                                    |
| `layout/PaneHead.vue`      | Header of a content area: `back`, `back-label`, `title`, `text`, `#actions`; `always` shows the way back everywhere                                                   |
| `layout/SectionLayout.vue` | A section with several pages (Settings): the list comes from `pages.ts`                                                                                               |
| `layout/SectionPage.vue`   | A page of a section: `title`, one sentence (`text`), `#actions`, then the content. `wide` for a table or chart (1160 px), else 780 px. `back` for a page one level up |
| `.flow`                    | Centred text column inside a `.scroll` area                                                                                                                           |

The window never scrolls, only the `.scroll` areas do. To bring an element into view, use `revealInScrollArea`
(`scroll.ts`), never `scrollIntoView`, which shifts the whole application.

Two settings for a route: `meta.bare` hides the navigation (the brand guide takes the whole screen), `meta.viewKey`
keeps the same page mounted from one address to another (the client list keeps its search and its scroll).

### Toolbox (`styles/app.css`)

- Buttons: `.btn` with `.primary`, `.ghost`, `.danger`, `.danger-solid`, `.sm`, `.lg`, `.icon`; `.btn.call` to call
  (with `<Handset />`), `.send` to send a message, `.link` inside a sentence.
- Choices: `.chips` (`.line`: one row that scrolls) and `.chip` (`aria-pressed`, `.sm`, `.count`), `.segmented`,
  `UiSegmented`.
- Fields: `input`, `select`, `textarea` are already styled. `UiField` adds the label, `.fields` the grid. A refused field
  has `aria-invalid="true"`: the Brick line and the exclamation mark come with it. The reason is read just below.
- Settings: `.cells` and `.cell` (`> .label` with `small` for the explanation, the control on the right; `.column` to
  stack). This is the default shape of a settings page.
- Blocks: `.card`, `.card-head`, `.section-title`, `.notice` (`.danger`, `.info`, `.ok`).
- Bubbles: `.them` for what we receive, `.me` for what we send, `.ahead` for what is planned.
- Tables: `.tbl-wrap > .tbl`, `.th-sort`, `.stack-sm` to stack it on a phone (each `td` has a `data-label`, the name has
  `.cell-main`), `.sticky-first`.
- Markers: `.tag`, `.status-dot`, `.kbd`, `.skeleton`, `.sticky-bar`.
- Helpers: `.muted`, `.text-2`, `.small`, `.xsmall`, `.num`, `.row`, `.spread`, `.stack`, `.grow`, `.ellipsis`,
  `.list-plain`, `.divider`, `.pre`, `.sr-only`.

A field or a button takes the right colour by itself, based on what holds it (`--field-bg`, `--btn-bg`). No hard-coded
value in a component: only the tokens of `styles/tokens.css`. On a phone, the `::after` of a chip, a `.sm` button or a
dropdown is taken: it brings its target up to 44 px.

### Components (`components/`)

| Component                                                           | Use                                                                                                                                     |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/UiSelect`                                                       | Dropdown: `v-model`, `options {value,label,hint,count}`, `variant` field, pill or bare, `prefix`                                        |
| `ui/UiMenu`                                                         | Action menu: `items {key,label,hint,icon,danger,separated,group,count,on}`, `@select(key)`, `trigger` slot                              |
| `ui/UiSwitch`, `ui/UiCheckbox`, `ui/UiRadioGroup`, `ui/UiSegmented` | Controls, all with `v-model`                                                                                                            |
| `clients/WhenChips`                                                 | When? Four dates said in words, or an exact date                                                                                        |
| `ui/RichTextEditor`, `ui/RichTextView`                              | Long formatted text; the value stays plain text                                                                                         |
| `UiField`                                                           | Label, help, field; `group` when there are several controls                                                                             |
| `FormDialog`                                                        | Small form: `title`, `submit-label`, `submit` (an error shows inside), `danger`. It asks before throwing away what was typed            |
| `Fold`                                                              | What can wait for one more click: `title`, `hint`, `count`, `small` in a panel. `name`: opened on one client, it stays open on the next |
| `feedback.ts`                                                       | `toast(message, tone, ms, action)`, `confirmAction()`, `ask()`, `copyText(valeur, message)`, `copyContact()`                            |
| `clients/keys.ts`                                                   | `isShortcut(event)` before any single-key shortcut: it stays silent in a field, a menu or a dialog                                      |
| `EmptyState`                                                        | Nothing to show: `title`, `text`, and the action as a slot                                                                              |
| `Icon`                                                              | Lucide paths, 16 to 22 px; add new ones in `Icon.vue`                                                                                   |
| `LevelMeter`                                                        | Gauge: `value` from 0 to 1, `mode="budget"` turns Brick at 90 %                                                                         |

Below 860 px, a list, a menu or a dialog becomes a sheet that slides up from the bottom, with nothing more to write.

**Dialogs.** `ConfirmDialog`, `FormDialog` and ⌘K go through `useModal` (`ui/modal.ts`): the last one opened is in front,
Esc closes only that one, the page behind stops responding, and focus goes back where it came from. A hand-made dialog
uses it too: a `Teleport` to `body`, `.scrim`, a box with `aria-modal="true"` and `tabindex="-1"`, all mounted by a
`v-if` when it opens.

**Trap.** An `emit()` after the component is unmounted is lost without any sign. If an action removes the component that
is waiting for its answer, the parent must check the result.

### Search

- The client list and ⌘K understand the same sentences, in both languages (`clients/ask.ts`). When possible, what is
  understood becomes a filter you can keep as a list.
- A client can be found by what we sell them, and by a field of that product, filled or empty ("Website" without its
  link): `productFields` in `shared/views.ts`, read by `lead-views.ts`. A field added in Settings can be searched right
  away: nothing is written for one product in particular.
- A page can be found by its name and by its `words` (`pages.ts`), written in `tr()` so that they work in French too.

### Phone, keyboard, screen readers

- Two breakpoints: 1100 px and 860 px (phone). Check at 1440, 1024, 860 and 390 px, with no horizontal scrolling of the
  page.
- 44 px touch targets, 16 px fields (already done in `app.css`). Nothing important only on hover.
- A real `<button>` or `<a>`, a name for every button without text, `aria-pressed` or `aria-current` on what is selected,
  one `h1` title per page. Focus stays visible.
- `prefers-reduced-motion` is handled by `app.css`. In JavaScript, a scroll takes `scrollMotion()` (`scroll.ts`), an
  animation checks `CALM_QUERY` (`viewport.ts`).

### Texts and languages

The interface is in English and in French. The English text is the key: `tr('Keep {name}', { name })`,
`{count:client|clients}` for plurals, `plural(n, 'client')` (its French is one entry, `'client|clients': 'client|clients'`),
`quoted()`, `withColon()`, and `trServer()` for a text that comes from the server (always in English, its French is in
`locales/fr-server.ts`).

French goes in `locales/fr/`, in the file of its part: `clients` (list, conversation), `record` (client record),
`board`, `find`, `sales`, `settings`, `brand`, `shell` (navigation, ⌘K, sign-in), `shared` if two parts use it. `menu` and `kit` hold those of the menu and of the modules' kit. A key is written only once. `pnpm i18n:check` reports
what is missing and what is no longer used.

- Dates, numbers, amounts: `format.ts` and `clients/words.ts`, or `formatter(currentLocale())` from `src/shared/base`.
  Never hard-code `'fr-FR'` or `Intl`.
- **Normal spaces everywhere**, in the code and in the translations: `tr()`, `withColon()` and `quoted()` add the
  non-breaking spaces on screen. Written in a key, they would make it impossible to find. Use the ’ apostrophe in
  anything that is displayed.
- We say "client", never "prospect" or "lead". Never "customer" either.
- Everything in the repository is written in English: code, comments, docs, file names, addresses, stored values. French
  is only in the translation files (`src/ui/locales/fr*`, `src/modules/<id>/ui/locales/fr.ts`,
  `modules/<id>/locales/fr.json`).

### Security

Every `href` or `src` built with data from the web goes through `safeUrl()` or `instagramHref()` (`shared/safe-url.ts`).
Never use `v-html` with this data.

## 3. Where things are

```text
src/ui/
  App.vue           the shell: navigation, account, banners
  router.ts         the addresses, and the old ones that lead to the right place
  layout/           the menu, shared layouts, search everywhere (⌘K)
    spaces/         "Everything", and what it takes to organise spaces
  brand/            the mark, the word, the handset, the round photo; guide/: the /brand page
  clients/          the client inbox: list, conversation, call, email
    table/ board/   the same list as a table, and as stages
    record/         a client's record
    import/         add clients from a file
  sales/            sales and quotes; the other pages come from modules
  settings/         all the settings
  components/       what is used in several places
  styles/           tokens.css then app.css
  locales/fr/       one translation file per part
```

Each area declares its addresses in `routes.ts`, and Sales and Settings declare their list of pages in `pages.ts`.

| Client address       | What you find there                                                          |
| -------------------- | ---------------------------------------------------------------------------- |
| `/clients/12`        | The conversation. `?write=mail` opens the message to write                   |
| `/clients/12/record` | The client's record. `?field=rooms.0.prices.1` goes straight to the field    |
| `/clients/12/sales`  | Their sales. `?new=1` opens one, filled with what we planned to sell to them |

## 4. What we took from others

| Subject                   | References                                                                                                                                                                                                                            | What we keep                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The client inbox          | [Quo](https://mobbin.com/screens/fb74585a-b354-40fb-a544-542f7ec2a5af), [Intercom](https://mobbin.com/screens/6651eeee-af04-4b98-a423-cd75800b43f1), [HubSpot](https://mobbin.com/screens/f486dfbd-2f24-4bde-9a45-68ab53b8eca5)       | One conversation per client: calls, emails and notes in the same thread                     |
| Write and call back later | [Intercom](https://mobbin.com/screens/60778106-fa33-4231-95a2-ce3362d8ff06), [Proton](https://mobbin.com/screens/f26ff84f-4dbe-425e-ae4c-d197ac4dee17), [Front](https://mobbin.com/screens/b1fa7fb0-4b0d-403b-890b-b4d4078ece45)      | "Send, and call them back in 3 days" in one gesture, dates said in words                    |
| Finding clients           | [Wrangle](https://mobbin.com/screens/792ddad9-bfa2-4cbc-bfbe-c34202290737), [Juicebox](https://mobbin.com/screens/90f31e41-5f08-49b7-98bc-0ff16e31fd71), [Wellfound](https://mobbin.com/screens/d74daa56-99f4-453a-8f00-b35df8d85eba) | You ask in your own words, sort one venue at a time by keyboard, with why each one is there |
| Search everywhere         | [Bonsai](https://mobbin.com/screens/dafa190c-f519-489e-a575-6b63716e57d3), [Mistral AI](https://mobbin.com/screens/8450c1c7-7c10-40a3-9af3-c9c234ac4b53)                                                                              | Last opened, then actions, then pages                                                       |
| Numbers                   | [Pipedrive](https://mobbin.com/screens/b1c356b5-460b-421c-9bfd-f8a72d989e4d), [Pin](https://mobbin.com/screens/760114c0-9a50-4d4e-81d5-851cb24043c1)                                                                                  | One sentence that gives the answer, then the chart                                          |

## 5. Decisions

- **One inbox rather than lists.** Today, Clients, the record, the emails to send and the call session are no longer
  separate pages: everything is done from the client's conversation.
- **A client can be due a call back and be waiting for an email.** Both are shown and noted together. The stage says
  where things stand, what is planned says what to do.
- **Money, prices and refusals are in Sales**, everything you set once is in Settings.
- **Old addresses still lead to the right place** (`router.ts`).
- **The database has not changed.** The redesign only touches the interface; the server also returns the photo, the
  contact, the capacity and the last note of each client.
