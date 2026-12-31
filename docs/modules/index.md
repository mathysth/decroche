---
title: What a module is
sidebar_position: 1
---

# What a module is

Décroche is a small core with modules around it. The core keeps clients, calls, emails, sales, accounts and settings.
Everything else is a module you switch on or off in **Settings → Modules**: searching for clients, contracts, competitors, the
assistant, and whatever you add.

A module can add a page, a tab on each client, a column, a filter, a table, an AI step, or a connection to another service. You never edit the core to do it.

The quickest way to make one is to [describe it in the app](./builder.md): AI writes it, you see it live, you publish it. For a
plain list with fields, [a form is enough](./no-code.md).

## Three forms

|            | Made in the app                                       | Code module                                      | Remote module                                       |
| ---------- | ----------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------- |
| Lives in   | Your database, edited in **Settings → Modules**       | `src/modules/<id>`                               | Any web service, in any language                    |
| Can add    | Pages, a block on a client, jobs, events and services | Everything on this site                          | Blocks and buttons on a client, reactions to events |
| Trusted    | No: closed frame, only [the core](./core.md)          | Fully: it runs inside the app, with all its data | No: signed calls, limited data, answers checked     |
| To install | Press **Publish**, or import its file                 | Add the folder, build, restart                   | Paste its address, accept what it asks for          |

Start in the app. Write a code module when you need your own tables or a place the other forms can’t reach, and install one only
if you trust its author. A [remote module](./remote.md) fits when the work already happens in another service.

## On and off

- Off, a module is gone from the interface, and its addresses answer 404.
- Turning it off **deletes nothing**. Its data is there when you turn it on again.
- Turning one on turns on the modules it [requires](./communication.md#requires-or-uses).
- The app builds and runs with any module folder removed, even all of them.

## Small modules to copy

`modules/expenses` and `modules/call-stats` are written [like the ones people build in the app](./builder.md): start there. These
are code modules, in `src/modules`:

| Module        | Shows how to                                                                                |
| ------------- | ------------------------------------------------------------------------------------------- |
| `places`      | Describe another trade, with no interface code                                              |
| `inbox`       | Read the signed-in person’s own mailbox, and hide a menu entry that makes no sense for them |
| `competitors` | Add a page, a filter and a column, and talk to `find`                                       |
| `refusals`    | React to a refusal, add AI steps with their instructions                                    |
| `contracts`   | Add something to a sale                                                                     |
| `custom`      | Add menu entries and client blocks that people create themselves                            |
| `find`        | Organise a large module, and let others plug into it                                        |

Ready? [Build one in the app](./builder.md), or [write your first code module](./quick-start.md).
