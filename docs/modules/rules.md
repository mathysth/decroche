---
title: Rules and checks
sidebar_position: 11
---

# Rules and checks

`pnpm typecheck` checks all of this and says what to fix.

## Boundaries

It refuses:

- the core importing a module;
- a module importing anything but its own files, `src/sdk`, and modules listed in its `requires`;
- a module talking to another one it does not name in `requires` or `uses`;
- `ui/` importing `server/`, or the reverse.

`server/` imports `sdk/server`, `sdk/database` and `sdk/shared`; `ui/` imports `sdk/ui`, `sdk/components` and `sdk/shared`; `shared/`
imports only `sdk/shared`.

If the SDK lacks something, export it there: do not reach around it.

## What never changes

Once a module is published, people have it in their databases. These stay as they are:

- its id, and the keys of its fields, settings, filters and pages;
- the names of its events, services, hooks and slots. Add a new one rather than changing what one means;
- each migration in `drizzle/`, and each step in `migrations`. Add another one.

## Before you share it

- [ ] It works with the module on, off, then on again.
- [ ] It works as a sales rep, who sees only their own clients.
- [ ] A deleted client disappears from it, and comes back when restored.
- [ ] Each required variable is in `env`, and no secret is in an answer or a log.
- [ ] `pnpm typecheck` passes.

## The examples on this site

Every code block with a file name is compiled by `pnpm docs:check`, against the real SDK. If an example stops working, the check
fails. It also fails when an entry point is missing from these pages.
