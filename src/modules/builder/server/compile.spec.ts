import { describe, expect, it } from 'vitest';

import { FIELD_TYPES, fieldKeys, simpleList } from '../shared/simple-list.js';
import { TEMPLATE_IDS, templates } from '../shared/templates.js';
import { compile } from './compile.js';

const manifest = (more: object = {}) =>
  JSON.stringify({
    name: 'Essai',
    pages: [{ label: 'Essai', file: 'Main.vue' }],
    ...more,
  });
const page = (script: string) =>
  `<script setup>\n${script}\n</script>\n<template><p>ok</p></template>`;

describe('compile', () => {
  it('compiles every starter module', async () => {
    const all = templates((text) => text);
    expect(all.map(({ id }) => id)).toEqual([...TEMPLATE_IDS]);
    for (const { files } of all) {
      const { errors, code } = await compile(files);
      expect(errors).toEqual([]);
      expect(code?.js).toBeTruthy();
    }
  });

  it('compiles a list, with or without a client, whatever the words', async () => {
    const all = FIELD_TYPES.map((type) => ({
      label: `The café's "${type}"`,
      type,
      ...(type === 'choice' ? { options: ["It's on", '"It’s off"'] } : {}),
    }));
    for (const fields of [all, all.slice(0, 1)]) {
      const { errors, code } = await compile(simpleList((text) => text, `The team's "1"`, fields));
      expect(errors).toEqual([]);
      expect(code?.js).toBeTruthy();
    }
  });

  it('gives each field a key of its own', () => {
    expect(fieldKeys(['Date de visite', 'date de visite', '2e tour', '???', 'id'])).toEqual([
      'dateDeVisite',
      'dateDeVisite2',
      'n2eTour',
      'champ',
      'id2',
    ]);
  });

  it('speaks French to the server when the module is written in English', async () => {
    const { manifest: card, code } = await compile({
      'module.json': manifest({
        name: 'Visits',
        pages: [{ path: 'visits', label: 'Visits', file: 'Main.vue' }],
        settings: [
          {
            key: 'pace',
            type: 'choice',
            label: 'Pace',
            default: 'Slow',
            choices: [
              { value: 'Slow', label: 'Slow' },
              { value: 'fast', label: 'Fast' },
            ],
          },
        ],
      }),
      'Main.vue': page(''),
      'locales/fr.json': JSON.stringify({ Visits: 'Visites', Pace: 'Rythme', Slow: 'Lent' }),
    });
    expect(card).toMatchObject({
      name: 'Visites',
      pages: [{ path: 'visits', label: 'Visites' }],
      settings: [
        {
          label: 'Rythme',
          default: 'Slow',
          choices: [
            { value: 'Slow', label: 'Lent' },
            { value: 'fast', label: 'Fast' },
          ],
        },
      ],
    });
    expect(code?.texts?.fr).toMatchObject({ Visits: 'Visites' });
    expect(code?.texts?.en).toMatchObject({ Visites: 'Visits', Lent: 'Slow' });
  });

  it('refuses what does not belong to it', async () => {
    for (const from of ['node:fs', 'axios', '../../server/db', 'https://exemple.com/a.js']) {
      const { errors } = await compile({
        'module.json': manifest(),
        'Main.vue': page(`import thing from '${from}'; console.log(thing);`),
      });
      expect(errors[0]?.file).toBe('Main.vue');
    }
  });

  it('keeps keys out of the pages', async () => {
    const { errors, code } = await compile({
      'module.json': manifest({ secrets: [{ name: 'API_KEY', label: 'Key' }] }),
      'Main.vue': page(
        `import { core } from 'decroche';\ncore.http.json({ url: 'https://a.example.com/?key={{API_KEY}}' });`,
      ),
    });
    expect(code).toBeNull();
    expect(errors[0]).toMatchObject({ file: 'Main.vue', line: 3 });
  });

  it('names the permission missing to listen, with the line', async () => {
    const files = {
      'module.json': manifest(),
      'Main.vue': page(`import { on } from 'decroche';\non('sale.changed', () => {});`),
    };
    const { errors, code } = await compile(files);
    expect(code).toBeNull();
    expect(errors).toEqual([
      { file: 'Main.vue', line: 3, message: expect.stringContaining('sales:read') },
    ]);
    const allowed = { ...files, 'module.json': manifest({ permissions: ['sales:read'] }) };
    expect((await compile(allowed)).errors).toEqual([]);
  });
});
