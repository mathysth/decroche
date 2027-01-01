---
title: Data sources
sidebar_position: 6.5
---

# Data sources

A source is a place where Décroche looks for new clients. Five come with it: Sirene, OpenStreetMap, Overture Maps, Foursquare and
the web. Yours are used next to them, in every search: the same switch, the same figures, the same removal of duplicates.

| You have                                           | Do this                                      | Code     |
| -------------------------------------------------- | -------------------------------------------- | -------- |
| A list, in a spreadsheet or another tool           | [Bring a file](#a-file)                      | None     |
| A directory or a service with an API               | [Plug in its address](#an-api)               | None     |
| A database of your own, a site with no API         | [Write a small service](#your-own-service)   | A little |
| A public database that would be useful to everyone | [Add it to Décroche](#a-source-for-everyone) | More     |

Only administrators can add a source.

## A file

Save your list as CSV, then open **Settings → Sources → Add a source → A file** and drop it. Columns are recognised by their name,
and you see what will be added before it is. A file is imported once: it isn’t asked again by later searches.

## An API

Any address that answers in JSON works, with or without a key. This example is real and free: the French register of
energy renovation companies. You can copy it as it is.

1. Open **Settings → Sources → Add a source → An API** and give it a name.
2. Paste the address, with a word in braces wherever it changes from one search to the next:

   ```
   https://data.ademe.fr/data-fair/api/v1/datasets/liste-des-entreprises-rge-2/lines?q={query}&geo_distance={lng},{lat},{radius}&size={limit}&page={page}
   ```

3. Under **Test it**, type `isolation` and `Lyon`, then press **Test**. Five companies appear.
4. Check what was recognised. To change a line, tap it and say what it is. Here, choose `siret` as the **Identifier**: this
   register has one line per certificate, and the same company would otherwise come back several times.
5. Press **Add this source**. Your next search uses it.

### What you can put in the address

| Word                      | Becomes                                                 |
| ------------------------- | ------------------------------------------------------- |
| `{query}`                 | What is searched for: “bakery”                          |
| `{city}`, `{country}`     | `Lyon`, `FR`                                            |
| `{lat}`, `{lng}`          | The middle of the area                                  |
| `{radius}`, `{radius_km}` | The distance from there to its edge, in metres or in km |
| `{limit}`                 | How many records per page                               |
| `{page}`, `{offset}`      | The page number, or how many records to skip            |

Without `{query}`, the source is asked once per search and its whole answer is read. Without `{page}` or `{offset}`, only the first
page is.

If the service expects a POST, choose **Send (POST)** and write the JSON it wants. The words go between quotes there too, even for
numbers: `{ "search": "{query}", "lat": "{lat}" }`.

### The key

Say where the service wants it: in the `Authorization` header, in another header, or in the address. Type it in **Key**, never in the
address itself. It is encrypted, nobody sees it again, and it only goes to that site, over `https://`.

### What is kept

Only the name is required. Website, phone, email, address, postcode, city, country, position, industry, SIRET and the public page of
the record are kept when you point at them. A value that doesn’t look right, such as a phone number with letters, is left out.

### When it doesn’t work

- **“It refuses your key”**: the key is wrong, or it goes in the wrong place. The service’s documentation says which header it reads.
- **“It answers, but with no records”**: try a word and a city you know it has.
- **Nothing appears in a search**: open the source in **Settings → Sources**. You see when it last answered, and what it found.
- **Its answer has changed**: run the test again and save.

One search reads at most 1,000 records from a source, over 20 pages and one minute. An address on your own network is refused: use a
service for that.

:::warning Check that you may

Look at the licence of the data before you call people with it. Some directories forbid it, and in Europe a person can ask where you
found them: Décroche keeps the name of the source on each client.

:::

## Your own service

For a private database, several APIs to combine, or a site that has none, write a small web service in the language you like. Décroche
sends it what is searched for and the area, and it answers with a list:

```json
{
  "records": [
    {
      "name": "Garage Martin",
      "externalId": "g-1042",
      "city": "Lyon",
      "phone": "+33 4 78 00 00 00"
    }
  ]
}
```

It is a [remote module](./remote.md) with the `leads:supply` permission. Add its address in **Settings → Modules**, and it shows up in
Sources by itself. [New clients](./remote.md#new-clients) has the exact format, and
[docs/examples/remote-module.mjs](https://github.com/mathysth/decroche/blob/main/docs/examples/remote-module.mjs) is a complete one
you can start from.

## A source for everyone

A free public database can be part of Décroche itself. A source is one file in `src/modules/find/server/sources/`, which says what it
is called and how to ask it:

```ts title="src/modules/find/server/sources/trades.ts"
import { fetchPublicJson } from '../../../../sdk/server.js';
import { roundedBox, OK, type SourceDefinition } from './registry.js';
import type { SourceQuery, SourceRecord, SourceResult } from './types.js';
import { toRecord } from './own/values.js';

interface Trade {
  id: string;
  name: string;
  phone?: string;
  city?: string;
}

async function fetchTrades(query: SourceQuery): Promise<SourceResult> {
  const found: SourceRecord[] = [];
  for (const { text, kind } of query.queries) {
    const address = new URL('https://trades.example.com/search');
    address.searchParams.set('q', text);
    address.searchParams.set('bbox', query.area.bbox.join(','));
    const answer = (await fetchPublicJson(address.href)) as { results: Trade[] };
    for (const { id, ...trade } of answer.results) {
      const from = { source: 'trades', name: 'Trades', kind, country: query.area.countryCode };
      const record = toRecord({ ...trade, externalId: id }, from);
      if (record) found.push({ ...record, license: 'CC BY 4.0' });
    }
  }
  return { records: found, detail: null };
}

export const tradesSource: SourceDefinition = {
  id: 'trades',
  name: 'Trades',
  type: 'builtin',
  enabledByDefault: false,
  availability: () => OK,
  fetch: fetchTrades,
  // Who is right when several sources give the same thing: the smallest number wins
  rank: { name: 20, phone: 10, address: 20 },
  cacheParams: (query) => ({ box: roundedBox(query), asked: query.queries }),
};
```

Then add it to the list in `builtin.ts`, add its id to `BuiltinSourceId`, and describe it in `src/modules/find/ui/source-names.ts`: what you find there,
which countries, what it costs. The cache, the merge, the figures and the screens do the rest. `osm.ts` is a good one to read first.
