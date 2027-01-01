/** The menu in workspaces, through real requests: who can change it, what is refused, and the old menu */

import { beforeAll, expect, it } from 'vitest';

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

it('leaves the team menu to administrators', async () => {
  const next = layout([{ id: 'own-abcdef', label: 'Direction', added: true, audience }]);
  expect((await put(sales, 'team/spaces', next)).status).toBe(403);
  expect((await put(admin, 'team/spaces', next)).status).toBe(200);
  expect((await read(sales)).team.spaces?.spaces[0]).toMatchObject({
    label: 'Direction',
    audience,
  });
});

it('keeps everyone’s own menu apart, without an audience', async () => {
  await put(sales, 'mine/spaces', layout([{ id: 'sell', label: 'Argent', audience }]));
  expect((await read(sales)).mine.spaces?.spaces).toEqual([{ id: 'sell', label: 'Argent' }]);
  expect((await read(admin)).mine.spaces).toBeUndefined();
  await put(sales, 'mine/spaces', { spaces: null });
  expect((await read(sales)).mine.spaces).toBeUndefined();
});

it.each([
  ['a made-up id', [{ id: 'x' }]],
  ['the same space twice', [{ id: 'sell' }, { id: 'sell' }]],
  ['an unknown field', [{ id: 'sell', html: '' }]],
  ['an icon that isn’t one', [{ id: 'sell', icon: '<svg>' }]],
  ['a name that is too long', [{ id: 'sell', label: 'a'.repeat(41) }]],
  [
    'a page both added and removed',
    [{ id: 'sell', items: [{ key: 'a', added: true, removed: true }] }],
  ],
  [
    'too many spaces',
    Array.from({ length: 81 }, (_, at) => ({ id: `own-${String(at).padStart(6, '0')}` })),
  ],
])('refuse %s', async (_, spaces) => {
  expect((await put(sales, 'mine/spaces', layout(spaces))).status).toBe(400);
});

it('reads the old menu, and clears it on the first rearrangement without touching the tabs', async () => {
  const nav = [{ key: 'clients' }, { key: 'find', hidden: true }];
  const tabs = [{ key: 'notes', label: 'Carnet' }];
  writeSetting(`layout.user.${sales.user.id}`, JSON.stringify({ nav, 'lead-tabs': tabs }));
  expect((await read(sales)).mine).toEqual({ nav, 'lead-tabs': tabs });
  await put(sales, 'mine/spaces', layout([{ id: 'sell' }]));
  const { mine } = await read(sales);
  expect(mine.nav).toBeUndefined();
  expect(mine['lead-tabs']).toEqual(tabs);
});

it('remembers the pages already opened, once each', async () => {
  await put(sales, 'seen', { keys: ['clients', 'find'] });
  await put(sales, 'seen', { keys: ['find', 'agenda'] });
  expect((await read(sales)).mine.seen).toEqual(['clients', 'find', 'agenda']);
});
