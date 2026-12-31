---
title: Make a simple list
sidebar_position: 4
---

# Make a simple list

Jobs, support requests, equipment on loan, partners, applications: if it’s a list with fields, you don’t need AI or code.

1. Go to **Settings → Modules**, press **Create a module**, then **Make a simple list, without AI or code**. Only admins see this
   button.
2. Give it a name and add the fields you need.
3. Press **Create**. You see it working before anyone else does. Put it online when it suits you.

## Fields

Short text, long text, number, amount, date, yes or no, choice from a list, link, email, phone, one of your clients, someone on
the team. Up to 40.

- With a **choice**, the page can also be shown as columns. Drag an entry to change it.
- With a **client**, each client gets a block with its entries and an add button. A salesperson never sees an entry about someone
  else’s client.
- Dictate an entry to the assistant: “Add the roof for Bakery Lenoir, 1,250 euros”. You confirm it with one click.
- The list can be searched, sorted, and saved as a CSV file for Excel.

## Changing it later

What you get is a [module like any other](./builder.md), with its pages and its data. In the editor, ask AI for what you want, or change
the files yourself:

- `fields.json` holds the fields. Add one there and it shows up in the form, the list and the CSV file.
- `module.json` lists the same fields under `assistant`: that’s how you can dictate an entry to the assistant.
- `Main.vue` is the page, `EntryDialog.vue` the form, `Client.vue` the block on a client.

Keep the `key` of a field when you rename it: that is where its values are.
