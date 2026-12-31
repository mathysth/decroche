/** Nos modules, dans le format de tout le monde : installés seuls, à jour tant que personne ne les change */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-shipped-'));
});

import type { CurrentUser } from '../../../sdk/server.js';
import { runAsUser, startApp } from '../../../testing/app.js';
import { deleteApp, publishApp } from './apps.js';
import { callerOf, codeOf, refreshApps, runningApp } from './engine.js';
import builder from './index.js';
import { callApp } from './methods.js';
import { FOLDER, isShipped, readFolder, shippedFiles, syncShipped } from './shipped.js';
import { getApp, saveFiles, versionFiles } from './store.js';

const { signIn } = startApp([builder]);
let admin: CurrentUser;
beforeAll(async () => {
  syncShipped();
  refreshApps();
  admin = (await signIn('admin')).user;
});

const publishDraft = (id: string, files: Record<string, string>) => {
  saveFiles(id, files, getApp(id).revision);
  return publishApp(id, { revision: getApp(id).revision, note: '', accept: true });
};

describe('modules livrés', () => {
  it('sont en ligne dès le premier lancement, sans leurs tests', () => {
    for (const id of ['expenses', 'call-stats']) {
      expect(isShipped(id)).toBe(true);
      expect(runningApp(id)?.version).toBe(1);
    }
    expect(Object.keys(readFolder(join(FOLDER, 'expenses'))).join()).not.toContain('.spec.');
  });

  it('ne se suppriment pas', () => {
    expect(() => deleteApp('expenses')).toThrow();
  });

  it('gardent la version de l’équipe, puis reprennent l’originale', async () => {
    const original = shippedFiles('call-stats')!;
    const own = { ...original, 'stats.js': `${original['stats.js']}\n// à nous\n` };
    await runAsUser(admin, () => publishDraft('call-stats', own));
    syncShipped();
    const { liveVersion } = getApp('call-stats');
    expect(versionFiles('call-stats', liveVersion!)).toEqual(own);

    await runAsUser(admin, () => publishDraft('call-stats', original));
    syncShipped();
    expect(getApp('call-stats').liveVersion).toBe(liveVersion! + 1);
  });
});

describe('dépenses', () => {
  const add = (input: unknown) =>
    callApp('server.run', { name: 'add', input }, callerOf(codeOf(runningApp('expenses')!)));

  it('note une dépense dictée à l’assistant, et refuse un montant faux', async () => {
    const good = { name: 'Site', amountCents: 1200, frequency: 'monthly', startsOn: '2026-12-01' };
    await runAsUser(admin, async () => {
      expect(await add(good)).toMatchObject({ name: 'Site', amountCents: 1200, included: true });
      await expect(add({ ...good, amountCents: 0 })).rejects.toThrow('montant');
    });
  });
});
