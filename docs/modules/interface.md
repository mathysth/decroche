---
title: Interface
sidebar_position: 5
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

Tabs, blocks, menu entries, Sales pages and Settings pages choose where they start with `after`. For pages and menu entries it
can be a list. The first one that exists wins, so your page finds its place even when its neighbour is off.

An administrator can then move, rename or hide each of them in **Settings → Tabs and blocks**, for the whole team. Each person
can arrange their own on top of it. The address or `key` is what gets stored, so it never changes. A Settings page joins the
group of the page it follows and cannot be moved.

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
