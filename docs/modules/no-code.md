---
title: Make a simple list
sidebar_position: 4
---

# Make a simple list

Jobs, support requests, equipment on loan, partners, applications: if it’s a list with fields, make it in the app.

1. Go to **Settings → Modules**, press **Create a module**, then **Make a simple list, without AI or code**. Only admins see this
   button.
2. Pick a template, or start from scratch.
3. Give it a name, add the fields you need, and create it.

It has its page in the menu right away for you, and for everyone else the next time they load the app.

## Fields

Short text, long text, number, amount, date, yes or no, choice from a list (with colours), link, email, phone, one of your
clients, someone on the team. The first field is always the name of the entry.

- With a **choice**, the page can also be shown as columns. Drag an entry to change it, or use the menu on its card.
- With a **client**, each client gets a block with its entries and an add button. An entry about a deleted client disappears, and
  returns when the client is restored.
- With an **amount**, the total of what is shown appears above the list.

## Changing it later

- Renaming a field or a choice keeps every value.
- A removed field hides its values. Put it back and they return.
- A field changes type only where values can follow: a text to a number, for example. If one value doesn’t fit, nothing changes and
  you are told. A client or a person never changes type.

## Who sees what

Either the whole team sees everything, or each person sees what they added and what is assigned to them. Admins see
everything. In both cases, salespeople never see an entry about someone else’s client. The server enforces this, exports and assistant
included.

## Sharing, turning off, deleting

- **Share as a template** saves the module as a JSON file: its name and fields, never its entries. **Import a template** shows it
  before creating anything. The file is checked strictly: no HTML, no code, no unknown key.
- Turned off, a module leaves the interface and keeps its data.
- Deleting it erases its entries for good. The app says how many, and offers both exports first.

## With AI

With an AI key, you can describe what you want to track. AI suggests a module, you correct it, then you create it. It uses the
model chosen for “Reading a client’s website” and counts in your budget.

## Limits

50 modules, 40 fields per module, 30 answers per choice, 20,000 entries per module, 5,000 rows per CSV import.

Need a chart, a calculation, a page of your own, another service? [Build a module in the app](./builder.md).
