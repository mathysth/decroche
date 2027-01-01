/** Security headers and refusal to restore during a job, through real requests */
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { startApp } from '../testing/app.js';
import { beginActivity } from './lib/activity.js';
import { createBackup, backupPath } from './services/backup/index.js';

const { base, signIn } = startApp();

it('protects its responses', async () => {
  const response = await fetch(`${base()}/auth/state`);
  const policy = response.headers.get('content-security-policy');
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(response.headers.get('strict-transport-security')).toBeNull();
});

it('refuses to restore while a job is running, then closes the session and lists the active accounts', async () => {
  const { headers: session } = await signIn('admin');
  const headers = { ...session, 'content-type': 'application/octet-stream' };
  const body = readFileSync(backupPath(createBackup('manuelle'))!);
  const restore = () => fetch(`${base()}/data/restore?pause=1`, { method: 'POST', headers, body });

  const end = beginActivity('client search');
  const refused = await restore();
  expect(refused.status).toBe(409);
  expect(((await refused.json()) as { message: string }).message).toContain('client search');
  end();

  const done = await restore();
  expect(done.status).toBe(200);
  const { activeAccounts } = (await done.json()) as { activeAccounts: { email: string }[] };
  expect(activeAccounts.map((account) => account.email)).toContain('admin@exemple.fr');
  expect((await fetch(`${base()}/auth/me`, { headers })).status).toBe(401);
});
