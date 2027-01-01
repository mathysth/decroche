# Contributing

Thank you for helping. For anything bigger than a fix, open an issue first so that we agree on the idea before you spend time on it.

## Run it

You need Node 22.13 or later and pnpm.

```bash
pnpm install
DATA_DIR=$(mktemp -d) pnpm dev
```

`DATA_DIR` gives you an empty database, away from your real one. The sign-in page offers to create the first account. To get some made-up clients, run `node scripts/demo.mjs` with `ADMIN_EMAIL` and `ADMIN_PASSWORD` set to that account.

## Before you open a pull request

```bash
pnpm typecheck
pnpm lint
pnpm test
```

- One subject per pull request, with a test when you change logic.
- Never edit a published migration: add another one.
- Leave real names, addresses and phone numbers out of code, tests and screenshots.

## Is it the core or a module?

If someone could do without it, it is a module. The core must make sense for any trade. [What a module is](./docs/modules/index.md) explains the difference, and [the rules](./docs/modules/rules.md) say what a module may do.

## Language

- Everything is written in English: code, comments, file names, addresses, displayed texts and server messages.
- French is a translation. In `modules/`, texts go in `t('…')` and their French in `locales/fr.json`. In `src/`, texts go in `tr('…')` and their French in `src/ui/locales/fr/`, or in the `ui/locales/fr.ts` of their module.
- `pnpm i18n:check` lists what is missing. If you do not write French, put your English text in both places and say so in the pull request.
- [The technical reference](./docs/reference.md) explains how each feature works.

## Licence

What you contribute is published under the [AGPL v3 or later](./LICENSE.md), like the rest.
