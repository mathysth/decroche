---
title: What a module is
sidebar_position: 1
---

# What a module is

Décroche is a small core with modules around it. The core keeps clients, calls, emails, sales, accounts and settings.
Everything else is a module you switch on or off in **Settings → Modules**: searching for clients, contracts, competitors, the
assistant, and whatever you add.

A module can add a page, a tab on each client, a column, a filter, a table, an AI step, or a connection to another service. You never edit the core to do it.

If you only want to keep track of something of your own (jobs, equipment on loan, applications…), you don’t need any code:
[create the module in the app](./no-code.md).

## Two forms

|            | Code module                                      | Remote module                                       |
| ---------- | ------------------------------------------------ | --------------------------------------------------- |
| Lives in   | `src/modules/<id>`                               | Any web service, in any language                    |
| Can add    | Everything on this site                          | Blocks and buttons on a client, reactions to events |
| Trusted    | Fully: it runs inside the app, with all its data | No: signed calls, limited data, answers checked     |
| To install | Add the folder, build, restart                   | Paste its address, accept what it asks for          |

Install a code module only if you trust its author, as you would for any program. If you only need to show something on a
client or react to an event, a [remote module](./remote.md) is safer and can be written in anything.

## On and off

- Off, a module is gone from the interface, and its addresses answer 404.
- Turning it off **deletes nothing**. Its data is there when you turn it on again.
- Turning one on turns on the modules it [requires](./communication.md#requires-or-uses).
- The app builds and runs with any module folder removed, even all of them.

## Small modules to copy

| Module        | Shows how to                                                                                |
| ------------- | ------------------------------------------------------------------------------------------- |
| `places`      | Describe another trade, with no interface code                                              |
| `inbox`       | Read the signed-in person’s own mailbox, and hide a menu entry that makes no sense for them |
| `expenses`    | Add a page and its table                                                                    |
| `competitors` | Add a page, a filter and a column, and talk to `find`                                       |
| `refusals`    | React to a refusal, add AI steps with their instructions                                    |
| `contracts`   | Add something to a sale                                                                     |
| `custom`      | Add menu entries and client blocks that people create themselves                            |
| `find`        | Organise a large module, and let others plug into it                                        |

Ready? [Write your first module](./quick-start.md). It takes a few minutes.
