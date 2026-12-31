import { expect, it } from 'vitest';

import { compile } from './compile.js';
import { runJob } from './runtime.js';

const serverOf = async (server: string) =>
  (await compile({ 'module.json': '{ "name": "Essai" }', 'server.js': server })).server!;
const host = (calls: unknown[] = []) => ({
  call: async (method: string, input: unknown) => {
    calls.push([method, input]);
    return { ok: true };
  },
  log: () => undefined,
});

it('ne donne que le core', async () => {
  const calls: unknown[] = [];
  const code = await serverOf(`import { action, core } from 'decroche';
action('look', async (input) => ({
  found: [typeof process, typeof fetch, typeof globalThis.__host],
  answer: await core.clients.get(input),
}));`);
  const value = await runJob(code, { kind: 'action', name: 'look', input: { id: 1 } }, host(calls));
  expect(value).toEqual({
    found: ['undefined', 'undefined', 'undefined'],
    answer: { ok: true },
  });
  expect(calls).toEqual([['clients.get', { id: 1 }]]);
});

it('arrête une boucle sans fin', async () => {
  const code = await serverOf(
    `import { action } from 'decroche'; action('spin', () => { for (;;); });`,
  );
  await expect(
    runJob(code, { kind: 'action', name: 'spin', input: null }, host()),
  ).rejects.toThrow();
});
