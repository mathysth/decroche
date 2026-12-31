---
title: Modules together
sidebar_position: 9
---

# Modules together

Modules can work together without importing each other. There are four ways, and each name is written `<module>.<name>`.

| I want to…                                | Use           | Like                     |
| ----------------------------------------- | ------------- | ------------------------ |
| Tell others something just happened       | an **event**  | A WordPress action       |
| Ask another module for something now      | a **service** | Calling a function       |
| Let others complete a value I am building | a **hook**    | A WordPress filter       |
| Let others add to one of my pages         | a **slot**    | A Joomla module position |

In every case, the other module may be off or not installed. Nothing breaks: the event has no listener, the service is `null`,
the hook returns your value unchanged, the slot stays empty.

## Describe it once

Whoever gives something describes it in its `shared/` folder. There is nothing to import or register.

```ts
// src/modules/visits/shared/links.ts
declare global {
  interface DecrocheEvents {
    /** A visit was written down */
    'visits.added': { visitedAt: string };
  }
  interface DecrocheServices {
    'visits.count': (leadId: number) => number;
  }
  interface DecrocheHooks {
    'visits.lines': { value: string[]; context: { leadId: number } };
  }
}
export {};
```

Whoever uses it **copies the lines it needs** into its own `shared/links.ts`. This is on purpose:

- either folder can be deleted, and the other still compiles;
- if the two descriptions differ, `pnpm typecheck` fails. A change you did not know about cannot slip through.

## Events

Declare the event in the manifest, then call `emit`.

```ts
// manifest
events: ([{ name: 'visits.added', about: 'Une visite vient d’être notée.' }],
  // server
  transaction(() => {
    saveVisit(leadId, visitedAt);
    emit('visits.added', { leadId, data: { visitedAt } });
  }));
```

Any module can listen:

```ts
on: {
  'visits.added': ({ leadId, at, data }) => { … },
},
```

- An event leaves **once the action is done**. If the transaction is cancelled, so is the event.
- A slow or failing listener delays nothing and breaks nothing. There is no retry.
- `leadId` is `null` when the event is about no client in particular.
- Add `remote: true` in the manifest to send it to [remote modules](./remote.md) too. Keep private data out of `data`.

### Events from the core

| Event                 | When                                                              | `data`                                |
| --------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `lead.created`        | A client is added                                                 | `source`                              |
| `lead.updated`        | Their record changes                                              |                                       |
| `lead.status_changed` | They move to another status                                       | `status`                              |
| `lead.refused`        | They say no: after a call, by email, or as you put it             | `source`, `callId`, `eventId`, `note` |
| `lead.unrefused`      | That was undone                                                   | `callId`, `eventId`                   |
| `lead.trashed`        | They are deleted, and can come back for 30 days                   |                                       |
| `lead.restored`       | They come back                                                    |                                       |
| `lead.deleted`        | They are erased for good                                          |                                       |
| `call.logged`         | A call is written down                                            | `outcome`                             |
| `email.sent`          | An email leaves                                                   | `kind`, `subject`                     |
| `email.replied`       | A client answers                                                  |                                       |
| `sale.changed`        | A sale, a payment, a quote, or what a module keeps on it, changes | `saleId`, `action`                    |

`note` is what you wrote down. It is `null` when there is none, or when the AI may not read it, and always for a
[remote module](./remote.md).

Forget what you know about a client only on `lead.deleted`, or in `lead.beforeDelete` for what is stored elsewhere.

### Events from the modules included

| Event           | When                                | `data`   |
| --------------- | ----------------------------------- | -------- |
| `find.accepted` | A company found is kept as a client | `itemId` |

## Services

A service is a function lent to other modules.

```ts
// visits lends it
services: { 'visits.count': (leadId) => countVisits(leadId) },

// loyalty borrows it
const count = service('visits.count')?.(leadId) ?? 0;
```

Ask for it each time you need it, never once at startup: the module can be switched off in between.

A service runs for the account making the request. The lender checks what that account may see, as in a route.

The interface has its own services, with `DecrocheUiServices` and `service` from `sdk/ui`. The assistant uses one,
`find.ask_url`, to open a search with the request already written.

## Hooks

A hook passes a value through each module that wants to complete it.

```ts
// visits builds a value and lets others complete it
const lines = runHook('visits.lines', ['Sonner au 2e étage'], { leadId });

// parking completes it
hooks: {
  'visits.lines': (lines, { leadId }) => [...lines, `Parking : ${parkingOf(leadId)}`],
},
```

Return the new value, or nothing to leave it as it is. A hook that throws is skipped. Hooks are synchronous: do slow work before,
in an event.

`find` has one: `find.notes`, the lines written in a client's notes when a company found is kept.

## Slots

Open a place in one of your pages, and say what the component receives.

```vue
<ModuleSlot name="visits.day" :date="date" />
```

Another module fills it:

```ts
slots: { 'visits.day': DayWeather },
```

`find` opens one: `find.candidate_prep`, on a company just found. The `found` block of [modules made in the app](./builder.md) goes there.

## Requires or uses

|             | `requires: ['places']`              | `uses: ['visits']`                         |
| ----------- | ----------------------------------- | ------------------------------------------ |
| Means       | Useless without it                  | Better with it                             |
| Switched on | Together                            | Separately                                 |
| Can import  | The other module's files            | Nothing: events, services, hooks and slots |
| In Settings | "Also turns on Studios and venues." | "Also works with Visits."                  |

A code module can require one from `modules/`, or one made in the app: it waits until that one is there.

Prefer `uses`. `pnpm typecheck` refuses a module that talks to another without naming it in either list.

[Two modules that talk](./tutorials/two-modules.md) puts all of this together.
