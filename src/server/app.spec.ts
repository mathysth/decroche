/** En-têtes de sécurité et refus de restaurer pendant un travail, par de vraies requêtes */
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-app-'));
});

import { startApp } from '../testing/app.js';
import { beginActivity } from './lib/activity.js';
import { createBackup, backupPath } from './services/backup/index.js';

const { base, signIn } = startApp();

it('pose la même politique que Caddy', async () => {
  const response = await fetch(`${base()}/auth/state`);
  const caddy = readFileSync(new URL('../../../../deploy/Caddyfile', import.meta.url), 'utf8');
  expect(caddy).toContain(
    `header Content-Security-Policy "${response.headers.get('content-security-policy')}"`,
  );
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(response.headers.get('strict-transport-security')).toBeNull();
});

it('ne restaure pas pendant un travail, puis ferme la session et liste les comptes actifs', async () => {
  const { headers: session } = await signIn('admin');
  const headers = { ...session, 'content-type': 'application/octet-stream' };
  const body = readFileSync(backupPath(createBackup('manuelle'))!);
  const restore = () => fetch(`${base()}/data/restore?pause=1`, { method: 'POST', headers, body });

  const end = beginActivity('recherche de clients');
  const refused = await restore();
  expect(refused.status).toBe(409);
  expect(((await refused.json()) as { message: string }).message).toContain('recherche de clients');
  end();

  const done = await restore();
  expect(done.status).toBe(200);
  const { activeAccounts } = (await done.json()) as { activeAccounts: { email: string }[] };
  expect(activeAccounts.map((account) => account.email)).toContain('admin@exemple.fr');
  expect((await fetch(`${base()}/auth/me`, { headers })).status).toBe(401);
});
