---
title: Your first module
sidebar_position: 5
---

# Your first module

This page is about a [code module](./index.md#three-forms), in `src/modules`. You rarely need one: start with
[how a module works](./anatomy.md).

You need Node 22.16 or later, and a copy of the code.

## 1. Create it

```bash
pnpm module:new weather "Weather" "The weather where your clients are."
```

This makes a folder that already works. There is nothing to register.

```
src/modules/weather/
  shared/manifest.ts     identity card, and everything that needs no code
  server/index.ts        what it does on the server
  ui/index.ts            what it adds to the interface (optional)
  ui/locales/fr.ts       French texts
```

The folder name is the module id: lowercase letters, digits and dashes. It is stored in databases, so it never changes.

## 2. Switch it on

```bash
DATA_DIR=$(mktemp -d) pnpm dev
```

`DATA_DIR` gives you an empty database, so your real one is safe. Folders are read at startup: restart after creating a module.
Then open **Settings → Modules** and switch it on. Open a client: your block is there, with the client's city.

## 3. Change it

`server/index.ts` returns the block. Change a label, save, and reload the page.

```ts
lead: {
  blocks: (leadId) => {
    const { city } = getLeadRow(leadId);
    return [
      {
        id: 'summary',
        title: 'Weather',
        items: [{ type: 'field', label: 'City', value: city ?? 'Unknown' }],
      },
    ];
  },
},
```

## 4. Check it

```bash
pnpm typecheck
```

It checks the types, the French translations, and that your module stays [within its boundaries](./rules.md). Each message says what to
fix.

## Written by an assistant

The same path works with a coding assistant. `AGENTS.md` gives it the rules and points it here. A prompt like this one is
enough:

> Create a module that reminds me of each client's birthday. Follow AGENTS.md, use the smallest entry point that works, and run
> pnpm typecheck until it passes.

Next, [pick the entry point](./entry-points.md) that does what you want.
