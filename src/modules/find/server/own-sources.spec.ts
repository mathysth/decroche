/** Sources et types écrits dans l'interface : droits, clé et suppression, par de vraies requêtes sur une base jetable */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-own-sources-'));
});

import { db } from '../../../sdk/server.js';
import { startApp } from '../../../testing/app.js';
import type { OwnSource, OwnSourceInput } from '../shared/own-sources.js';
import find from './index.js';
import { findSource, sourceName } from './sources/registry.js';

const { base, signIn } = startApp([find]);
const KEY = 'sk-une-cle-secrete';
const source = (more: Partial<OwnSourceInput['config']> = {}): OwnSourceInput => ({
  name: 'Annuaire',
  key: KEY,
  config: {
    url: 'https://api.exemple.fr/?q={query}',
    method: 'GET',
    body: '',
    auth: { place: 'header', name: 'X-Api-Key' },
    listPath: [],
    mapping: { name: ['name'] },
    firstPage: 1,
    pageSize: 50,
    maxPages: 1,
    ...more,
  },
});
const TYPE = {
  label: 'Garage',
  plural: 'Garages',
  words: ['garage'],
  osm: ['shop=car_repair'],
  naf: ['45.20A'],
  overture: [],
  google: null,
};

it('réserve tout à un administrateur, garde la clé pour elle et son nom après elle', async () => {
  const { headers: admin } = await signIn('admin');
  const { headers: sales } = await signIn('sales');
  const send = async (method: string, path: string, body: unknown, as = admin) => {
    const response = await fetch(`${base()}/modules/find/sources${path}`, {
      method,
      headers: { ...as, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, text: await response.text() };
  };

  for (const [method, path] of [
    ['GET', '/own/own-1'],
    ['POST', '/own'],
    ['PUT', '/own/own-1'],
    ['DELETE', '/own/own-1'],
    ['POST', '/own/test'],
    ['POST', '/types'],
    ['PUT', '/types/my-garage'],
    ['DELETE', '/types/my-garage'],
  ] as const)
    expect([
      method,
      path,
      (await send(method, path, method === 'GET' ? undefined : {}, sales)).status,
    ]).toEqual([method, path, 403]);

  const added = await send('POST', '/own', source());
  expect(added.status).toBe(201);
  expect(added.text).not.toContain(KEY);
  const { id, hasKey } = JSON.parse(added.text) as OwnSource;
  expect(hasKey).toBe(true);
  const row = () => JSON.stringify(db().prepare('SELECT * FROM find_own_sources').all());
  expect(row()).not.toContain(KEY);
  expect(findSource(id)?.name).toBe('Annuaire');

  // La clé gardée ne part pas vers un autre site
  const { key: _, ...moved } = source({ url: 'https://autre.fr/?q={query}' });
  expect((await send('PUT', `/own/${id}`, moved)).status).toBe(400);
  const elsewhere = { config: moved.config, id, query: 'garage', city: 'Lyon' };
  expect((await send('POST', '/own/test', elsewhere)).status).toBe(400);
  const { key: _key, ...same } = source({ url: 'https://api.exemple.fr/v2?q={query}' });
  expect((await send('PUT', `/own/${id}`, same)).status).toBe(200);
  expect((await send('POST', '/own', source({ url: 'http://127.0.0.1/' }))).status).toBe(400);

  expect((await send('DELETE', `/own/${id}`, undefined)).status).toBe(200);
  expect(findSource(id)).toBeUndefined();
  expect(sourceName(id)).toBe('Annuaire');
  expect(row()).not.toContain('api.exemple.fr');

  const typed = await send('POST', '/types', TYPE);
  expect(typed.status).toBe(201);
  expect(JSON.parse(typed.text)).toMatchObject({
    ownTypes: [{ id: 'my-garage', words: ['garage'] }],
    config: { placeKinds: { 'my-garage': true } },
  });
  expect((await send('POST', '/types', TYPE)).status).toBe(400);
  expect((await send('PUT', '/types/my-garage', { ...TYPE, osm: ['x"];out;'] })).status).toBe(400);
  expect((await send('DELETE', '/types/my-garage', undefined)).status).toBe(200);
});
