---
title: Interface
sidebar_position: 8
---

# Interface

`ui/index.ts` lists what the module adds. The interface is written in Vue 3.

```ts
export default defineUiModule({
  id: 'visits',
  leadPages: [{ path: 'visits', label: tr('Visites'), icon: 'calendar', component: VisitsPage }],
});
```

In a component placed on a client, `useLead()` gives the client, and `act()` to change it:

| Returned by the server     | Read in the interface    |
| -------------------------- | ------------------------ |
| `lead.detail`              | `lead.modules.<id>`      |
| `lead.facts`               | `lead.facts.<id>`        |
| `status`                   | `moduleStatus('<id>')`   |
| `settings` in the manifest | `moduleSettings('<id>')` |

## Look

A module looks like the rest of the app without any styling of its own. The look belongs to the core; a module only says what to
show.

- Start a page from `SectionPage`, in `sdk/components`. It brings the title, the actions and the margins.
- Use the components in `src/sdk/components.ts`: buttons, fields, menus, switches, empty states.
- For the rest, use the classes and variables listed in `docs/design-notes.md`. Never write a colour or a size by hand: change
  `src/ui/styles/tokens.css` once, and every module follows.
- One main button per page. Green is only for calling.

## Placement

The menu is made of spaces, each with its own pages. Name the subject of your module in its manifest and its pages go to the
matching space, marked “New” until each person opens them once:

| `category` | What the module is for              | Starting space |
| ---------- | ----------------------------------- | -------------- |
| `prospect` | Finding clients and contacting them | Prospecting    |
| `follow`   | Looking after the ones you have     | Follow-up      |
| `sell`     | Quotes, contracts, money            | Sales          |
| `manage`   | Figures and running the business    | Overview       |

A space with too few pages joins another one, so a small menu stays small. Without a `category`, a page in `navPages` is in
**All**, and the menu offers to put it in a space. Pages in `salesPages` go to Sales. One page can name another space than its
module with its own `category`.

Tabs, blocks, menu pages and Settings pages choose where they start with `after`. For pages it can be a list. The first one
that exists wins, so your page finds its place even when its neighbour is off.

An administrator can then arrange all of it in **Settings → Menu, tabs and blocks**, for the whole team: create spaces, put a
page in several of them, rename it, change its icon. Each person can arrange their own on top of it. The address or `key` is
what gets stored, so it never changes. A Settings page joins the group of the page it follows and cannot be moved.

A page outside every space keeps its address and stays in **All** and in the ⌘K search. A space kept for some people only
tidies the menu: it is not an access right. Protect the page on the server, and use `shown` when it makes no sense for someone.

## Slots

A slot is a place in an existing page where modules put a component.

| Slot                          | Where                                                                       |
| ----------------------------- | --------------------------------------------------------------------------- |
| `lead-nav`                    | After a client's tabs                                                       |
| `record-top`                  | Top of the record (`RecordSlotProps`, `RecordSlotEmits`)                    |
| `record-body`                 | Middle of the record, to edit it (`v-model` of the draft)                   |
| `thread-entry`                | In a client's conversation, under a call or a note (`ThreadEntrySlotProps`) |
| `thread-end`                  | At the end of the conversation (`ThreadEndSlotProps`)                       |
| `sale-card`                   | On a sale, in the client's sales (`SaleSlotProps`, `SaleSlotEmits`)         |
| `budget-cells`, `budget-more` | Settings → Models and budget, for one more limit (`BudgetSlotProps`)        |

A module can also [open slots in its own pages](./communication.md#slots) for others to fill.

## Texts

French is the key: `tr('Noter une visite')`. English goes in `ui/locales/en.ts`: `en` for texts passed to `tr()` or `plural()`,
`enServer` for the manifest and server messages. `pnpm i18n:check` lists what is missing or unused. Do not translate again what
the core already translates.
