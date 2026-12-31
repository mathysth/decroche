/** Droits sur les recherches et note d'un client, par de vraies requêtes sur une base jetable */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-find-'));
});

import { currentSettings, db, insertLead } from '../../../sdk/server.js';
import { runAsUser, startApp } from '../../../testing/app.js';
import { leadScore } from './db/searches.js';
import find from './index.js';
import { assertSearchAccess, duplicateVisibility } from './search/access.js';

const { base, signIn } = startApp([find]);
const now = new Date().toISOString();
const addSearch = (userId: number): number =>
  Number(
    db()
      .prepare(
        `INSERT INTO discovery_searches (prompt, entity_type, criteria_json, enrichments_json, queries_json, target_count,
          model, verify_model, user_id, created_at, updated_at) VALUES ('p', 'studio', '[]', '[]', '[]', 10, 'm', 'm', ?, ?, ?)`,
      )
      .run(userId, now, now).lastInsertRowid,
  );
const addLead = (name: string): number =>
  insertLead({
    name,
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'manuel',
  });

it('garde chaque commercial dans ses recherches', async () => {
  const { user: admin, headers: adminHeaders } = await signIn('admin');
  const { user: sales, headers } = await signIn('sales');
  const [adminSearch, salesSearch] = [addSearch(admin.id), addSearch(sales.id)];
  const adminLead = runAsUser(admin, () => addLead('Admin'));
  const salesLead = runAsUser(sales, () => addLead('Léa'));

  runAsUser(sales, () => {
    expect(() => assertSearchAccess(salesSearch)).not.toThrow();
    expect(() => assertSearchAccess(adminSearch)).toThrow('Recherche introuvable');
  });
  const read = async (path: string, as: Record<string, string>) =>
    (await fetch(`${base()}/modules/find${path}`, { headers: as })).status;
  expect(await read(`/searches/${salesSearch}`, headers)).toBe(200);
  expect(await read(`/searches/${adminSearch}`, headers)).toBe(404);
  // L'identifiant est vérifié une fois décodé
  expect(await read(`/searches/%3${adminSearch}`, headers)).toBe(404);
  for (const path of ['/benchmark', '/learning', '/sources/overview'])
    expect([path, await read(path, headers)]).toEqual([path, 403]);
  expect(await read('/learning', adminHeaders)).toBe(200);

  // Raisons des doublons : selon le propriétaire de la recherche, pas selon qui la lance
  const bySales = duplicateVisibility(salesSearch);
  expect([bySales.lead(salesLead), bySales.lead(adminLead)]).toEqual([true, false]);
  expect([bySales.search(salesSearch), bySales.search(adminSearch)]).toEqual([true, false]);
  const byAdmin = duplicateVisibility(adminSearch);
  expect([byAdmin.lead(salesLead), byAdmin.search(salesSearch)]).toEqual([true, true]);

  // Le plafond des réglages ne limiterait personne si un commercial pouvait le dépasser
  const max = currentSettings().discoveryMaxUsdPerSearch;
  const setCap = async (maxUsd: number | null) =>
    (
      await fetch(`${base()}/modules/find/searches/${salesSearch}/cap`, {
        method: 'PUT',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ maxUsd }),
      })
    ).status;
  expect(await setCap(max + 1)).toBe(403);
  expect(await setCap(max)).toBe(200);
  expect(await setCap(null)).toBe(200);

  expect(leadScore(salesLead)).toBeNull();
});
