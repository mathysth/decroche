---
title: Two modules that talk
sidebar_position: 1
---

# Two modules that talk

We will write `visits`, which counts visits to a client, and `loyalty`, which marks the regulars. Each works without the other.

## Visits

Its identity card says which event it sends.

```ts title="src/modules/visits/shared/manifest.ts"
import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'visits',
  name: 'Visits',
  description: 'Counts the visits made to each client.',
  version: '1.0.0',
  events: [{ name: 'visits.added', about: 'A visit was just logged.' }],
};
```

It describes what it gives to others: an event, and a function they can call.

```ts title="src/modules/visits/shared/links.ts"
declare global {
  interface DecrocheEvents {
    'visits.added': { visitedAt: string };
  }
  interface DecrocheServices {
    'visits.count': (leadId: number) => number;
  }
}
export {};
```

It has a table, described in its own file.

```ts title="src/modules/visits/server/schema.ts"
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import { leads } from '../../../sdk/database.js';

export const visitsLog = sqliteTable(
  'visits_log',
  {
    id: integer().primaryKey(),
    lead_id: integer()
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    visited_at: text().notNull(),
  },
  (table) => [index('visits_log_lead').on(table.lead_id)],
);
```

Run `pnpm db:generate --name add-visits`. It writes the migration in `drizzle/`, to commit with the module.

On each client, it has a block, and a button in that block.

```ts title="src/modules/visits/server/index.ts"
import { count, eq } from 'drizzle-orm';

import { db, defineServerModule, emit, nowIso, transaction } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { visitsLog } from './schema.js';

const countVisits = (leadId: number): number =>
  db().select({ total: count() }).from(visitsLog).where(eq(visitsLog.lead_id, leadId)).get()
    ?.total ?? 0;

function add(leadId: number): void {
  const visitedAt = nowIso();
  transaction(() => {
    db().insert(visitsLog).values({ lead_id: leadId, visited_at: visitedAt }).run();
    emit('visits.added', { leadId, data: { visitedAt } });
  });
}

export default defineServerModule({
  manifest,
  services: { 'visits.count': countVisits },
  lead: {
    blocks: (leadId) => [
      {
        id: 'visits',
        title: 'Visits',
        items: [{ type: 'field', label: 'Done so far', value: String(countVisits(leadId)) }],
        actions: [{ id: 'add', label: 'Log a visit' }],
      },
    ],
    runAction: (leadId, actionId) => {
      if (actionId === 'add') add(leadId);
    },
  },
});
```

That is a complete module. There is no interface code: the app draws the block.

## Loyalty

It works better with `visits`, and says so with `uses`.

```ts title="src/modules/loyalty/shared/manifest.ts"
import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'loyalty',
  name: 'Loyalty',
  description: 'Marks the regulars.',
  version: '1.0.0',
  uses: ['visits'],
  settings: [
    {
      key: 'regularAfter',
      label: 'Visits to become a regular',
      type: 'number',
      default: 3,
      min: 1,
    },
  ],
};
```

It copies the two lines it needs. It never imports `visits`.

```ts title="src/modules/loyalty/shared/links.ts"
declare global {
  interface DecrocheEvents {
    'visits.added': { visitedAt: string };
  }
  interface DecrocheServices {
    'visits.count': (leadId: number) => number;
  }
}
export {};
```

It writes down the day a client becomes a regular.

```ts title="src/modules/loyalty/server/schema.ts"
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import { leads } from '../../../sdk/database.js';

export const loyaltyRegulars = sqliteTable('loyalty_regulars', {
  lead_id: integer()
    .primaryKey()
    .references(() => leads.id, { onDelete: 'cascade' }),
  since: text().notNull(),
});
```

Run `pnpm db:generate --name add-loyalty` for this table too. Then it listens to the visits, and shows a badge.

```ts title="src/modules/loyalty/server/index.ts"
import { eq } from 'drizzle-orm';

import { db, defineServerModule, moduleSettings, service } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { loyaltyRegulars } from './schema.js';

const regularSince = (leadId: number) =>
  db().select().from(loyaltyRegulars).where(eq(loyaltyRegulars.lead_id, leadId)).get();

export default defineServerModule({
  manifest,
  on: {
    'visits.added': ({ leadId, data }) => {
      if (!leadId) return;
      const { regularAfter } = moduleSettings<{ regularAfter: number }>('loyalty');
      if ((service('visits.count')?.(leadId) ?? 0) < regularAfter) return;
      db()
        .insert(loyaltyRegulars)
        .values({ lead_id: leadId, since: data.visitedAt })
        .onConflictDoNothing()
        .run();
    },
  },
  lead: {
    blocks: (leadId) =>
      regularSince(leadId)
        ? [
            {
              id: 'loyalty',
              title: 'Loyalty',
              items: [{ type: 'badge', text: 'Regular', tone: 'ok' }],
            },
          ]
        : [],
  },
});
```

## Try it

Restart, switch both on, open a client and press **Log a visit** three times. Reload the page: the badge is there.

Now switch `visits` off. Its block goes, the badge stays, and nothing breaks. Switch it back on: the count is still 3.

## Why two modules

You could write both in one folder. Two are worth it when one is useful alone, or when someone may want to replace the other. If
neither is true, keep one module.
