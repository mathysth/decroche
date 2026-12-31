---
title: Remote modules
sidebar_position: 8
---

# Remote modules

A web service that answers four addresses. [remote-module.mjs](../examples/remote-module.mjs) is a complete one,
without dependencies.

## Calls

| Call                | Body                               | Answer                                                           |
| ------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `GET /manifest`     | none, not signed                   | `id`, `name`, `description`, `version`, `author?`, `permissions` |
| `POST /lead/blocks` | `{ leadId, lead }`                 | `{ blocks: LeadBlock[] }`                                        |
| `POST /lead/action` | `{ leadId, action, lead }`         | any 2xx                                                          |
| `POST /events`      | `{ name, leadId, at, data, lead }` | any 2xx                                                          |

## Permissions

| Permission     | Gives                                                                 |
| -------------- | --------------------------------------------------------------------- |
| `lead:read`    | `lead`: id, name, city, website, status. Without it, `lead` is `null` |
| `lead:contact` | Emails, phones and contact name in `lead` (with `lead:read`)          |
| `lead:blocks`  | `/lead/blocks` and `/lead/action` are called                          |
| `events`       | `/events` is called                                                   |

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

## Limits

5 seconds and 256 KB per answer, no redirection, 5 blocks of 30 items and 5 actions. Links are http(s) only. Online,
the address must be public and in HTTPS; on your own computer, `localhost` works.
