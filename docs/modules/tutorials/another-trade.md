---
title: Another trade, or consumers
sidebar_position: 2
---

# Another trade, or consumers

Décroche works for any company. To look for a precise trade, an administrator can describe it in **Settings → Sources → Add a
type of client**: a name, the words to look for, and what the free databases call it. No code.

A module goes further: it adds fields to the clients, questions for the AI, and a sentence for the phone. Décroche comes with one,
`places`, for music studios and venues, off until you switch it on. Yours can describe restaurants, dentists, or people instead
of companies. All of it fits in the manifest.

## Restaurants

```ts title="src/modules/restaurants/shared/manifest.ts"
import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'restaurants',
  name: 'Restaurants',
  description: 'Cherche des restaurants et note leurs couverts.',
  version: '1.0.0',
  leadKinds: [
    {
      id: 'restaurant',
      label: 'Restaurant',
      plural: 'Restaurants',
      about: 'sert des repas sur place',
      usual: true,
      opening: 'Bonjour, je suis bien au restaurant {name} ?',
      words: { fr: 'restaurants?|brasseries?', en: 'restaurants?|diners?' },
    },
  ],
  recordFields: [
    { key: 'seats', label: 'Couverts', type: 'number', ask: 'Nombre de couverts en salle' },
    { key: 'service', label: 'Service', type: 'choice', choices: ['Midi', 'Soir', 'Les deux'] },
  ],
  search: { examples: ['Des brasseries à Lille avec une terrasse'] },
};
```

```ts title="src/modules/restaurants/server/index.ts"
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';

export default defineServerModule({ manifest });
```

Switch it on, and the app sells to restaurants. Searches look for them, the AI
reads the number of seats on their website, and the phone script opens with the right sentence.

## Consumers

The same way, a client can be a person.

```ts title="src/modules/consumers/shared/manifest.ts"
import type { ModuleManifest } from '../../../sdk/shared.js';

export const manifest: ModuleManifest = {
  id: 'consumers',
  name: 'Particuliers',
  description: 'Suit des particuliers à la place des entreprises.',
  version: '1.0.0',
  leadKinds: [
    {
      id: 'person',
      label: 'Particulier',
      plural: 'Particuliers',
      about: 'une personne, pas une entreprise',
      usual: true,
      opening: 'Bonjour, je suis bien avec {name} ?',
    },
  ],
  recordFields: [
    { key: 'household', label: 'Personnes au foyer', type: 'number' },
    { key: 'consent', label: 'Accepte d’être contacté', type: 'boolean' },
    { key: 'need', label: 'Ce qu’il cherche', type: 'long-text' },
  ],
};
```

```ts title="src/modules/consumers/server/index.ts"
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';

export default defineServerModule({ manifest });
```

Then arrange the screen in **Settings → Menu, tabs and blocks**: rename “Établissement”, and hide “Son entreprise”. Switch `find` off:
it looks for companies.

:::warning Calling consumers

Rules are stricter than for companies, and differ by country. Many require consent before a call or an email. The field above
writes consent down, but nothing stops a call without it.

:::
