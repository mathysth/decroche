---
title: Another trade, or consumers
sidebar_position: 2
---

# Another trade, or consumers

Décroche works for any company. To look for a precise trade, an administrator can describe it in **Settings → Sources → Add a
type of client**: a name, the words to look for, and what the free databases call it.

A module goes further: it adds fields to the clients, questions for the AI, and a sentence for the phone. You don’t write any code, it
all fits in `module.json`. Décroche comes with one, **Studios and venues**, for places people hire. It’s off until you switch it on,
and you can open it to read how it’s made, or change it.

## Restaurants

In **Settings → Modules → Create a module**, start from the example **A trade**. It’s this file:

```json title="module.json"
{
  "name": "Restaurants",
  "description": "Looks for restaurants and notes their seats.",
  "icon": "binoculars",
  "category": "prospect",
  "trade": {
    "kinds": [
      {
        "id": "restaurant",
        "label": "Restaurant",
        "plural": "Restaurants",
        "about": "serves meals on site",
        "usual": true,
        "opening": "Hi, is this {name}, the restaurant?",
        "words": { "fr": "restaurants?|brasseries?", "en": "restaurants?|diners?" },
        "sections": ["hours"]
      }
    ],
    "fields": [
      {
        "key": "seats",
        "label": "Seats",
        "type": "number",
        "ask": "Number of seats in the dining room"
      },
      {
        "key": "service",
        "label": "Service",
        "type": "choice",
        "choices": ["Lunch", "Dinner", "Both"]
      }
    ],
    "examples": ["Bistros in Melbourne with outdoor seating"],
    "targets": [
      {
        "id": "restaurant",
        "label": "Restaurants",
        "entityType": "restaurant",
        "naf": [{ "code": "56.10A" }],
        "osm": ["amenity=restaurant"],
        "overture": ["restaurant"],
        "foursquare": ["Restaurant"]
      }
    ]
  }
}
```

Publish it, and the app sells to restaurants. Searches look for them, the AI reads the number of seats and the opening hours on their
website, and the phone script opens with the right sentence.

| Key        | What it does                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| `kinds`    | The kinds of clients. `id` is stored with each client, so it never changes once published              |
| `sections` | What a kind has on its record: `rooms` with their prices, `hours`, and `on-site` for facilities        |
| `fields`   | Fields added to every record. With `ask`, the AI fills them from the website                           |
| `fit`      | What makes a good client, checked on each company found                                                |
| `columns`  | What a search finds out about each company. `always` asks it every time, `matches` avoids asking twice |
| `examples` | Searches suggested in Find                                                                             |
| `targets`  | Where to look in the free databases: NAF codes, OpenStreetMap tags, Overture and Foursquare categories |
| `exclude`  | Companies to leave out when one of these words is in their name, with the reason                       |

The AI can write it too: “A module for dentists, with their number of chairs and whether they take new patients.”

## Consumers

The same way, a client can be a person.

```json title="module.json"
{
  "name": "Consumers",
  "description": "Follows people instead of companies.",
  "icon": "user",
  "trade": {
    "kinds": [
      {
        "id": "person",
        "label": "Person",
        "plural": "People",
        "about": "a person, not a company",
        "usual": true,
        "opening": "Hi, am I speaking with {name}?"
      }
    ],
    "fields": [
      { "key": "household", "label": "People at home", "type": "number" },
      { "key": "consent", "label": "Agrees to be contacted", "type": "boolean" },
      { "key": "need", "label": "What they’re looking for", "type": "long-text" }
    ]
  }
}
```

Then arrange the screen in **Settings → Menu, tabs and blocks**: rename “Company”, and hide “Their company”. Switch `find` off: it
looks for companies.

:::warning Calling consumers

Rules are stricter than for companies, and differ by country. Many require consent before a call or an email. The field above
writes consent down, but nothing stops a call without it.

:::
