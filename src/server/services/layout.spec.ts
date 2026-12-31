/** Le menu en espaces, par de vraies requêtes : qui peut le changer, ce qui est refusé, et le menu d'avant */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeAll, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-layout-'));
});

import type { Layouts } from '../../shared/layout.js';
import { startApp } from '../../testing/app.js';
import { writeSetting } from '../db/settings.js';

const { base, signIn } = startApp();
let admin: Awaited<ReturnType<typeof signIn>>;
let sales: Awaited<ReturnType<typeof signIn>>;
beforeAll(async () => {
  admin = await signIn('admin');
  sales = await signIn('sales');
});

type Account = typeof admin;
const put = ({ headers }: Account, path: string, body: unknown) =>
  fetch(`${base()}/layout/${path}`, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const read = async ({ headers }: Account) =>
  (await (await fetch(`${base()}/layout`, { headers })).json()) as Layouts;
const layout = (spaces: unknown[]) => ({
  spaces: { base: ['prospect', 'sell'], spaces, pages: [] },
});
const audience = { roles: ['admin'], users: [] };

it('laisse le menu de l’équipe aux administrateurs', async () => {
  const next = layout([{ id: 'own-abcdef', label: 'Direction', added: true, audience }]);
  expect((await put(sales, 'team/spaces', next)).status).toBe(403);
  expect((await put(admin, 'team/spaces', next)).status).toBe(200);
  expect((await read(sales)).team.spaces?.spaces[0]).toMatchObject({
    label: 'Direction',
    audience,
  });
});

it('garde le menu de chacun à part, sans « pour qui »', async () => {
  await put(sales, 'mine/spaces', layout([{ id: 'sell', label: 'Argent', audience }]));
  expect((await read(sales)).mine.spaces?.spaces).toEqual([{ id: 'sell', label: 'Argent' }]);
  expect((await read(admin)).mine.spaces).toBeUndefined();
  await put(sales, 'mine/spaces', { spaces: null });
  expect((await read(sales)).mine.spaces).toBeUndefined();
});

it.each([
  ['un identifiant inventé', [{ id: 'x' }]],
  ['deux fois le même espace', [{ id: 'sell' }, { id: 'sell' }]],
  ['un champ inconnu', [{ id: 'sell', html: '' }]],
  ['une icône qui n’en est pas une', [{ id: 'sell', icon: '<svg>' }]],
  ['un nom trop long', [{ id: 'sell', label: 'a'.repeat(41) }]],
  [
    'une page ajoutée et enlevée',
    [{ id: 'sell', items: [{ key: 'a', added: true, removed: true }] }],
  ],
  [
    'trop d’espaces',
    Array.from({ length: 81 }, (_, at) => ({ id: `own-${String(at).padStart(6, '0')}` })),
  ],
])('refuse %s', async (_, spaces) => {
  expect((await put(sales, 'mine/spaces', layout(spaces))).status).toBe(400);
});

it('lit le menu d’avant, et l’efface au premier rangement sans toucher aux onglets', async () => {
  const nav = [{ key: 'clients' }, { key: 'find', hidden: true }];
  const tabs = [{ key: 'notes', label: 'Carnet' }];
  writeSetting(`layout.user.${sales.user.id}`, JSON.stringify({ nav, 'lead-tabs': tabs }));
  expect((await read(sales)).mine).toEqual({ nav, 'lead-tabs': tabs });
  await put(sales, 'mine/spaces', layout([{ id: 'sell' }]));
  const { mine } = await read(sales);
  expect(mine.nav).toBeUndefined();
  expect(mine['lead-tabs']).toEqual(tabs);
});

it('retient les pages déjà ouvertes, une fois chacune', async () => {
  await put(sales, 'seen', { keys: ['clients', 'find'] });
  await put(sales, 'seen', { keys: ['find', 'agenda'] });
  expect((await read(sales)).mine.seen).toEqual(['clients', 'find', 'agenda']);
});
