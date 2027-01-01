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
  it('compile chaque module de départ', async () => {
    const all = templates((text) => text);
    expect(all.map(({ id }) => id)).toEqual([...TEMPLATE_IDS]);
    for (const { files } of all) {
      const { errors, code } = await compile(files);
      expect(errors).toEqual([]);
      expect(code?.js).toBeTruthy();
    }
  });

  it('compile une liste, avec ou sans client, quels que soient les mots', async () => {
    const all = FIELD_TYPES.map((type) => ({
      label: `L'été "${type}"`,
      type,
      ...(type === 'choice' ? { options: ["L'un", '"L’autre"'] } : {}),
    }));
    for (const fields of [all, all.slice(0, 1)]) {
      const { errors, code } = await compile(simpleList((text) => text, `L'essai "1"`, fields));
      expect(errors).toEqual([]);
      expect(code?.js).toBeTruthy();
    }
  });

  it('donne à chaque champ une clé à lui', () => {
    expect(fieldKeys(['Date de visite', 'date de visite', '2e tour', '???', 'id'])).toEqual([
      'dateDeVisite',
      'dateDeVisite2',
      'n2eTour',
      'champ',
      'id2',
    ]);
  });

  it('parle français au serveur quand le module est écrit en anglais', async () => {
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

  it('refuse ce qui n’est pas à lui', async () => {
    for (const from of ['node:fs', 'axios', '../../server/db', 'https://exemple.com/a.js']) {
      const { errors } = await compile({
        'module.json': manifest(),
        'Main.vue': page(`import thing from '${from}'; console.log(thing);`),
      });
      expect(errors[0]?.file).toBe('Main.vue');
    }
  });

  it('garde les clés hors des pages', async () => {
    const { errors, code } = await compile({
      'module.json': manifest({ secrets: [{ name: 'API_KEY', label: 'Clé' }] }),
      'Main.vue': page(
        `import { core } from 'decroche';\ncore.http.json({ url: 'https://a.example.com/?key={{API_KEY}}' });`,
      ),
    });
    expect(code).toBeNull();
    expect(errors[0]).toMatchObject({ file: 'Main.vue', line: 3 });
  });

  it('dit le droit qui manque pour écouter, avec la ligne', async () => {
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
