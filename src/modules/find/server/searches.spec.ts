/** Permissions on searches and a client's note, through real requests on a throwaway database */

import { expect, it } from 'vitest';

import { currentSettings, db, insertLead } from '../../../sdk/server.js';
import { runAsUser, startApp } from '../../../testing/app.js';
import { leadScore } from './db/searches.js';
import find from './index.js';
import { discoverySearches } from './schema.js';
import { assertSearchAccess, duplicateVisibility } from './search/access.js';

const { base, signIn } = startApp([find]);
const now = new Date().toISOString();
const addSearch = (userId: number): number =>
  db()
    .insert(discoverySearches)
    .values({
      prompt: 'p',
      entity_type: 'studio',
      criteria_json: '[]',
      enrichments_json: '[]',
      queries_json: '[]',
      target_count: 10,
      model: 'm',
      verify_model: 'm',
      user_id: userId,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: discoverySearches.id })
    .get().id;
const addLead = (name: string): number =>
  insertLead({
    name,
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'manual',
  });

it('keeps each salesperson to their own searches', async () => {
  const { user: admin, headers: adminHeaders } = await signIn('admin');
  const { user: sales, headers } = await signIn('sales');
  const [adminSearch, salesSearch] = [addSearch(admin.id), addSearch(sales.id)];
  const adminLead = runAsUser(admin, () => addLead('Admin'));
  const salesLead = runAsUser(sales, () => addLead('Léa'));

  runAsUser(sales, () => {
    expect(() => assertSearchAccess(salesSearch)).not.toThrow();
    expect(() => assertSearchAccess(adminSearch)).toThrow('Search not found');
  });
  const read = async (path: string, as: Record<string, string>) =>
    (await fetch(`${base()}/modules/find${path}`, { headers: as })).status;
  expect(await read(`/searches/${salesSearch}`, headers)).toBe(200);
  expect(await read(`/searches/${adminSearch}`, headers)).toBe(404);
  // The identifier is checked once decoded
  expect(await read(`/searches/%3${adminSearch}`, headers)).toBe(404);
  for (const path of ['/benchmark', '/learning', '/sources/overview'])
    expect([path, await read(path, headers)]).toEqual([path, 403]);
  expect(await read('/learning', adminHeaders)).toBe(200);

  // Duplicate reasons: based on the search owner, not on who launches it
  const bySales = duplicateVisibility(salesSearch);
  expect([bySales.lead(salesLead), bySales.lead(adminLead)]).toEqual([true, false]);
  expect([bySales.search(salesSearch), bySales.search(adminSearch)]).toEqual([true, false]);
  const byAdmin = duplicateVisibility(adminSearch);
  expect([byAdmin.lead(salesLead), byAdmin.search(salesSearch)]).toEqual([true, true]);

  // The cap from the settings would limit nobody if a salesperson could exceed it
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
