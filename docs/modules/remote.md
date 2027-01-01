---
title: Remote modules
sidebar_position: 10
---

# Remote modules

A web service that answers a few addresses. [remote-module.mjs](../examples/remote-module.mjs) is a complete one,
without dependencies.

## Calls

| Call                 | Body                               | Answer                                                           |
| -------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `GET /manifest`      | none, not signed                   | `id`, `name`, `description`, `version`, `author?`, `permissions` |
| `POST /lead/blocks`  | `{ leadId, lead }`                 | `{ blocks: LeadBlock[] }`                                        |
| `POST /lead/action`  | `{ leadId, action, lead }`         | any 2xx                                                          |
| `POST /events`       | `{ name, leadId, at, data, lead }` | any 2xx                                                          |
| `POST /leads/search` | `LeadSupplyQuery`                  | `{ records: SuppliedLead[] }`                                    |

## Permissions

| Permission     | Gives                                                                 |
| -------------- | --------------------------------------------------------------------- |
| `lead:read`    | `lead`: id, name, city, website, status. Without it, `lead` is `null` |
| `lead:contact` | Emails, phones and contact name in `lead` (with `lead:read`)          |
| `lead:blocks`  | `/lead/blocks` and `/lead/action` are called                          |
| `events`       | `/events` is called                                                   |
| `leads:supply` | `/leads/search` is called: the module becomes a source of new clients |

An administrator accepts them when adding the module. If a new version asks for more, they have to accept again.

## Signature

The secret is shown once, when the module is added. Every POST carries:

- `x-decroche-timestamp`: seconds since 1970. Refuse it beyond 300 seconds.
- `x-decroche-signature`: `sha256=` + HMAC-SHA256 in hexadecimal of `<timestamp>.<path>.<raw body>`.

`path` is the one in the table, even if the module's address has a folder. Compare in constant time, on the raw body, before
parsing it.

```python
expected = "sha256=" + hmac.new(secret.encode(), f"{timestamp}.{path}.".encode() + body, "sha256").hexdigest()
ok = hmac.compare_digest(expected, signature) and abs(time.time() - int(timestamp)) <= 300
```

## Events

A remote module receives the [events of the core](./communication.md#events-from-the-core), and those a module declares with
`remote: true`. There is no retry. `lead` is `null` when the event is about no client.

## New clients

With `leads:supply`, the module shows up in **Settings → Sources** next to the others: same switch, same figures, same
merge with what the other sources found. It is asked once per search and per area, and its answer is kept as long as theirs.

```json
{
  "queries": ["garage", "body shop"],
  "city": "Lyon",
  "country": "FR",
  "latitude": 45.758,
  "longitude": 4.835,
  "radius": 9100,
  "bbox": [4.77, 45.7, 4.9, 45.81],
  "limit": 500
}
```

Search around the point, `radius` in metres, or in the box: west, south, east, north. Then answer:

```json
{
  "records": [
    {
      "name": "Garage Martin",
      "externalId": "g-1042",
      "website": "https://garage-martin.example",
      "phone": "+33 4 78 00 00 00",
      "address": "12 rue des Lilas",
      "postcode": "69003",
      "city": "Lyon",
      "country": "FR",
      "latitude": 45.7601,
      "longitude": 4.8502
    }
  ]
}
```

- Only `name` is required. Also understood: `email`, `siret` (14 digits), `category`, `closed`, and `url`, your public page
  about this client.
- Keep the same `externalId` for the same client, so it is never counted twice.
- An unknown field or a badly written value refuses the whole answer, and the search goes on without it. Leave out what you
  don't know, or write `null`.

The types are `LeadSupplyQuery` and `SuppliedLead` in `src/shared/modules.ts`.

:::tip No module needed

If a service already answers in JSON, an administrator can plug it in from **Settings → Sources → Add a source**, without
code: its address, its key, and a click on each field. [Data sources](./sources.md) shows how.

:::

## Limits

5 seconds and 256 KB per answer (20 seconds, 1 MB and 500 clients for `/leads/search`), no redirection, 5 blocks of 30 items and 5 actions. Links are http(s) only. Online,
the address must be public and in HTTPS; on your own computer, `localhost` works.
