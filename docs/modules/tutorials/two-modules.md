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
  name: 'Visites',
  description: 'Compte les visites faites chez chaque client.',
  version: '1.0.0',
  events: [{ name: 'visits.added', about: 'Une visite vient d’être notée.' }],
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

It has a table, a block on each client, and a button in that block.

```ts title="src/modules/visits/server/index.ts"
import { db, defineServerModule, emit, nowIso, transaction } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';

const count = (leadId: number): number =>
  (
    db().prepare('SELECT COUNT(*) AS total FROM visits_log WHERE lead_id = ?').get(leadId) as {
      total: number;
    }
  ).total;

function add(leadId: number): void {
  const visitedAt = nowIso();
  transaction(() => {
    db()
      .prepare('INSERT INTO visits_log (lead_id, visited_at) VALUES (?, ?)')
      .run(leadId, visitedAt);
    emit('visits.added', { leadId, data: { visitedAt } });
  });
}

export default defineServerModule({
  manifest,
  migrations: [
    `CREATE TABLE visits_log (
       id INTEGER PRIMARY KEY,
       lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
       visited_at TEXT NOT NULL
     );
     CREATE INDEX visits_log_lead ON visits_log(lead_id)`,
  ],
  services: { 'visits.count': count },
  lead: {
    blocks: (leadId) => [
      {
        id: 'visits',
        title: 'Visites',
        items: [{ type: 'field', label: 'Déjà faites', value: String(count(leadId)) }],
        actions: [{ id: 'add', label: 'Noter une visite' }],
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
  name: 'Fidélité',
  description: 'Repère les habitués.',
  version: '1.0.0',
  uses: ['visits'],
  settings: [
    {
      key: 'regularAfter',
      label: 'Visites pour être un habitué',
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

It writes down the day a client becomes a regular, and shows it.

```ts title="src/modules/loyalty/server/index.ts"
import { db, defineServerModule, moduleSettings, service } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';

const regularSince = (leadId: number) =>
  db().prepare('SELECT since FROM loyalty_regulars WHERE lead_id = ?').get(leadId) as
    { since: string } | undefined;

export default defineServerModule({
  manifest,
  migrations: [
    `CREATE TABLE loyalty_regulars (
       lead_id INTEGER PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
       since TEXT NOT NULL
     )`,
  ],
  on: {
    'visits.added': ({ leadId, data }) => {
      if (!leadId) return;
      const { regularAfter } = moduleSettings<{ regularAfter: number }>('loyalty');
      if ((service('visits.count')?.(leadId) ?? 0) < regularAfter) return;
      db()
        .prepare('INSERT OR IGNORE INTO loyalty_regulars (lead_id, since) VALUES (?, ?)')
        .run(leadId, data.visitedAt);
    },
  },
  lead: {
    blocks: (leadId) =>
      regularSince(leadId)
        ? [
            {
              id: 'loyalty',
              title: 'Fidélité',
              items: [{ type: 'badge', text: 'Habitué', tone: 'ok' }],
            },
          ]
        : [],
  },
});
```

## Try it

Restart, switch both on, open a client and press **Noter une visite** three times. Reload the page: the badge is there.

Now switch `visits` off. Its block goes, the badge stays, and nothing breaks. Switch it back on: the count is still 3.

## Why two modules

You could write both in one folder. Two are worth it when one is useful alone, or when someone may want to replace the other. If
neither is true, keep one module.
