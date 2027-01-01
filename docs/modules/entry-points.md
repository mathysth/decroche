---
title: Entry points
sidebar_position: 6
---

# Entry points

Pick the first line that does the job. The complete, commented lists are the types: `ServerModule` in
`src/server/modules/types.ts` and `UiModule` in `src/ui/modules/types.ts`.

## Clients

| I want to…                                               | Use                                                                                                          | Where    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------- |
| Add a field to every client, filled by the AI or by hand | [`recordFields`](./data.md#fields)                                                                           | manifest |
| Sell to another trade, or to people                      | [`trade`](./tutorials/another-trade.md) in `module.json`, no code; `leadKinds` and `search` in a code module | manifest |
| Show something on a client, with buttons                 | [`lead.blocks`, `lead.runAction`](./data.md#blocks)                                                          | server   |
| Add a tab on each client                                 | `leadPages`                                                                                                  | ui       |
| Add a block with its own interface                       | `leadCards`                                                                                                  | ui       |
| Add a column to the client list                          | `lead.facts`, then `columns`, and `sorts` for the AI                                                         | both     |
| Add a filter to the client list                          | `filters`, and `ai.filters` for the written search                                                           | both     |
| Add a shortcut next to the filters                       | `listLinks`                                                                                                  | ui       |
| Give each client a score                                 | `lead.score`, and `scores: true`                                                                             | both     |
| Bring in new clients                                     | `moreClients`, `origin`                                                                                      | ui       |
| React when a client says no, and undo it                 | [`lead.refused`, `lead.unrefused`](./communication.md#events-from-the-core) in `on`, `onRefused`             | both     |
| Say a client is won                                      | `lead.isWon`, `wonText`                                                                                      | both     |
| Refresh something before a client opens                  | `lead.beforeOpen`                                                                                            | server   |
| Show rooms, opening hours or facilities on a record      | `sections` on a kind of client                                                                               | manifest |
| Clean up before a client is erased                       | `lead.beforeDelete`, `deleteWarning`                                                                         | both     |
| Add columns to the export                                | `exportColumns`                                                                                              | server   |
| Write a line in the conversation                         | `thread`                                                                                                     | ui       |
| Help on the phone                                        | `opening`, `mainPhoneHint`                                                                                   | ui       |
| Mark photos                                              | `photoMark`                                                                                                  | ui       |
| Reload the client while work runs                        | `isWorking`                                                                                                  | ui       |

## Pages and interface

| I want to…                                     | Use                                                                       | Where    |
| ---------------------------------------------- | ------------------------------------------------------------------------- | -------- |
| Add an entry in the main menu                  | `navPages`, with its page in `routes`                                     | ui       |
| Choose the menu space of its pages             | [`category`](./interface.md#placement) in the manifest                    | manifest |
| Hide that entry from people it can’t help      | `shown` on a `navPages` entry                                             | ui       |
| Put one page in another space than its module  | `category` on a `navPages` or `salesPages` entry                          | ui       |
| Add entries that people create themselves      | a `navPages` or `leadCards` getter, read again on each change             | ui       |
| Read or answer from someone’s own mailbox      | [`core.mail`](./core.md#the-persons-mailbox), in a module made in the app | page     |
| Add a page in Sales, in Settings, or anywhere  | `salesPages`, `settingsPages`, `routes`                                   | ui       |
| Open a panel next to any page, with a shortcut | `panel`                                                                   | ui       |
| Add lines to the ⌘K search                     | `commands`                                                                | ui       |
| Put a component in an existing page            | [`slots`](./interface.md#slots)                                           | ui       |
| Add something to Settings → Modules            | slots `modules-actions` (its button) and `modules-top`                    | ui       |
| Add a help sentence next to a field            | `hints`                                                                   | ui       |
| Warn administrators at the top of the app      | `notices`                                                                 | ui       |
| Show that work is running                      | `busy` on a `navPages` entry, `refresh`                                   | ui       |
| Let people change how it works                 | [`settings`](./data.md#settings) in the manifest                          | manifest |

## Sales

| I want to…                                 | Use                                          | Where  |
| ------------------------------------------ | -------------------------------------------- | ------ |
| Add something to a sale                    | `sale.detail`, `saleLinks`, slot `sale-card` | both   |
| Say when a sale is due                     | `sale.schedule`                              | server |
| Write a sale's extra values in the journal | `sale.audited`, then `journal`               | both   |

## Emails and AI

| I want to…                                | Use                                                        | Where  |
| ----------------------------------------- | ---------------------------------------------------------- | ------ |
| Put a link or an image in emails          | `email.tokens`, `email.image`, `emailTokens`, `emailImage` | both   |
| Change what the AI writes                 | `ai.prompts`, `ai.emailBrief`, `ai.finishEmail`            | server |
| Tell the AI more about a client           | `ai.recordFacts`                                           | server |
| Let the assistant act in a module         | [`ai.actions`](./builder.md#from-the-assistant)            | server |
| Let the assistant read a module's data    | [`ai.tables`](./data.md#assistant)                         | server |
| Add an AI step with its own instructions  | `ai.steps`, then `systemPrompt(id)`                        | server |
| Teach the AI from people's choices        | `ai.learnedRules`                                          | server |
| Follow what a search costs                | `ai.spent`                                                 | server |
| Let people choose the model of an AI task | `aiTasks`                                                  | ui     |
| Show whether a server key is set          | `keys`                                                     | ui     |

## Server and other services

| I want to…                                               | Use                                                                     | Where    |
| -------------------------------------------------------- | ----------------------------------------------------------------------- | -------- |
| Store data                                               | [`server/schema.ts`](./data.md#tables), a description of its tables     | server   |
| Change stored data once                                  | [`migrations`](./data.md#steps-written-by-hand)                         | server   |
| Answer the interface                                     | [`leadRoutes`, `routes`](./data.md#routes)                              | server   |
| React when something happens                             | [`on`](./communication.md#events)                                       | server   |
| React to everything, whatever its name                   | `onAny`                                                                 | server   |
| Talk to another module                                   | [`events`, `services`, `hooks`](./communication.md)                     | both     |
| Search more kinds of places in open databases            | `search.targets`, `search.exclude`                                      | manifest |
| Look for new clients in another way                      | [`search.engine`](./core.md), behind the `search.*` methods of the core | server   |
| Let people write their own kinds of clients              | `businessTypes`                                                         | server   |
| Bring in new clients from another service                | [`leads:supply`](./remote.md#new-clients), in a remote module           | remote   |
| Suggest values until something is set                    | `defaults`                                                              | server   |
| Prepare something at startup                             | `start`                                                                 | server   |
| Resume work cut by a restart                             | `resume`                                                                | server   |
| Take over what had no author, for the very first account | `firstAccount`                                                          | server   |
| Tell the interface what is configured                    | `status`, read with `moduleStatus(id)`                                  | server   |
| Explain how to connect it to another service             | `env` in the manifest, `settings` in the interface                      | both     |

Nothing fits? Add an entry point to the types, in neutral words: it must make sense for a module you have never heard of.
