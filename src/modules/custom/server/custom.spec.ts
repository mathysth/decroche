/** Les modules sur mesure par de vraies requêtes : droits, valeurs, changements sans perte, suppression et retour */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-custom-'));
});

import { db, insertLead } from '../../../sdk/server.js';
import { runAsUser, startApp } from '../../../testing/app.js';
import type { Definition, OwnedModule } from '../shared/definition.js';
import type { Entry, EntryPage, FoundEntry, ImportReport } from '../shared/entries.js';
import custom from './index.js';

const { base, signIn } = startApp([custom]);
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

const [CLIENT, WHO, REF, AMOUNT] = ['fclient00', 'fwho00000', 'fref00000', 'famount00'];
const DEFINITION = {
  name: 'Chantiers',
  singular: 'chantier',
  plural: 'chantiers',
  icon: 'home',
  category: 'follow',
  access: 'team',
  fields: [
    { type: 'text', label: 'Nom' },
    { id: CLIENT, type: 'client', label: 'Client' },
    { id: WHO, type: 'person', label: 'Responsable' },
    { id: REF, type: 'text', label: 'Référence' },
    { id: AMOUNT, type: 'amount', label: 'Montant' },
  ],
};
const written = ({ name, singular, plural, icon, category, access, fields }: Definition) => ({
  name,
  singular,
  plural,
  icon,
  category,
  access,
  fields,
});

it('tient les droits, garde les valeurs et rend ce qui revient', async () => {
  const { headers: admin } = await signIn('admin');
  const { user: sales, headers: rep } = await signIn('sales');
  const send = async <T>(method: string, path: string, body?: unknown, as = admin) => {
    const response = await fetch(`${base()}${path}`, {
      method,
      headers: { ...as, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      text,
      data: (response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null) as T,
    };
  };
  const root = '/modules/custom';
  const mine = runAsUser(sales, () => addLead('À elle'));
  const other = addLead('À un autre');

  /* Créer : un administrateur seulement */
  expect((await send('POST', `${root}/definitions`, DEFINITION, rep)).status).toBe(403);
  const created = await send<OwnedModule>('POST', `${root}/definitions`, DEFINITION);
  expect(created.status).toBe(201);
  const { id } = created.data;
  const definition = `${root}/definitions/${id}`;
  const entries = `${root}/${id}/entries`;
  for (const [method, path] of [
    ['GET', `${root}/definitions`],
    ['GET', definition],
    ['PUT', definition],
    ['DELETE', definition],
    ['PUT', `${definition}/enabled`],
    ['GET', `${definition}/file`],
    ['GET', `${definition}/entries.csv`],
    ['POST', `${root}/definitions/read-file`],
    ['POST', `${root}/definitions/draft`],
  ] as const)
    expect((await send(method, path, method === 'GET' ? undefined : {}, rep)).status).toBe(403);

  /* Des entrées : la sienne, celle du client d'un autre, une sans client */
  const add = async (values: Record<string, unknown>, as = admin) =>
    send<Entry>('POST', entries, { values }, as);
  const own = (await add({ title: 'Toiture', [CLIENT]: mine, [REF]: 'R1', [AMOUNT]: 1000 })).data;
  const hidden = (await add({ title: 'Secret', [CLIENT]: other, [REF]: 'R2', [AMOUNT]: 5 })).data;
  await add({ title: '=1+1', [REF]: 'R3' });
  expect((await add({ title: '' })).status).toBe(400);
  expect((await add({ title: 'x', [AMOUNT]: '12' })).status).toBe(400);
  expect((await add({ title: 'x', inconnu: 1 })).status).toBe(400);

  /* Un commercial : ni la ligne, ni son compte, ni son total, ni son nom par la recherche ou l'export */
  const seen = (await send<EntryPage>('GET', entries, undefined, rep)).data;
  expect(seen.entries.map(({ values }) => values.title).sort()).toEqual(['=1+1', 'Toiture']);
  expect(seen).toMatchObject({ count: 2, totals: { [AMOUNT]: 1000 } });
  for (const [method, path, body] of [
    ['GET', `${entries}/${hidden.id}`, undefined],
    ['PATCH', `${entries}/${hidden.id}`, { values: { title: 'x' } }],
    ['DELETE', `${entries}/${hidden.id}`, undefined],
    ['GET', `/leads/${other}${root}/${id}`, undefined],
  ] as const)
    expect((await send(method, path, body, rep)).status).toBe(404);
  const search = await send<FoundEntry[]>('GET', `${root}/search?q=secret`, undefined, rep);
  expect(search.data).toEqual([]);
  const csv = (await send('GET', `${root}/${id}/entries.csv`, undefined, rep)).text;
  expect(csv).toContain("'=1+1");
  expect(csv).not.toContain('Secret');
  expect((await add({ title: 'x', [CLIENT]: other }, rep)).status).toBe(400);
  expect((await add({ title: 'x', [WHO]: 1 }, rep)).status).toBe(400);
  expect((await add({ title: 'À elle', [WHO]: sales.id }, rep)).status).toBe(201);

  /* Un client effacé pour de bon : son entrée ne passe pas à toute l'équipe */
  const gone = addLead('Effacé');
  const orphan = `${entries}/${(await add({ title: 'Orpheline', [CLIENT]: gone })).data.id}`;
  db().prepare('DELETE FROM leads WHERE id = ?').run(gone);
  expect((await send('GET', orphan, undefined, rep)).status).toBe(404);
  expect((await send<Entry>('GET', orphan)).data.values).toEqual({ title: 'Orpheline' });
  await send('DELETE', orphan);

  /* « Chacun voit les siennes » */
  const read = async () => (await send<OwnedModule>('GET', definition)).data;
  const save = async (change: (now: ReturnType<typeof written>) => object, seenAt?: string) => {
    const now = await read();
    return send<OwnedModule>('PUT', definition, {
      definition: { ...written(now), ...change(written(now)) },
      seen: seenAt ?? now.updatedAt,
    });
  };
  const before = (await read()).updatedAt;
  expect((await save(() => ({ access: 'own' }))).status).toBe(200);
  expect((await save(() => ({ access: 'team' }), before)).status).toBe(409);
  const alone = (await send<EntryPage>('GET', entries, undefined, rep)).data;
  expect(alone.entries.map(({ values }) => values.title)).toEqual(['À elle']);
  await save(() => ({ access: 'team' }));

  /* Un client supprimé disparaît de l'entrée, puis y revient */
  const clientOf = async () =>
    (await send<Entry>('GET', `${entries}/${own.id}`)).data.values[CLIENT!];
  expect(await clientOf()).toMatchObject({ id: mine });
  await send('DELETE', `/leads/${mine}`);
  expect(await clientOf()).toBeUndefined();
  await send('POST', `/trash/${mine}/restore`);
  expect(await clientOf()).toMatchObject({ id: mine });

  /* Un champ retiré garde ses valeurs ; un type impossible ne change rien */
  const refOf = async () => (await send<Entry>('GET', `${entries}/${own.id}`)).data.values[REF!];
  await save(({ fields }) => ({ fields: fields.filter((field) => field.id !== REF) }));
  expect(await refOf()).toBeUndefined();
  await save(({ fields }) => ({ fields: fields.map(({ removed: _, ...field }) => field) }));
  expect(await refOf()).toBe('R1');
  const typed = (type: string) =>
    save(({ fields }) => ({
      fields: fields.map((field) => (field.id === REF ? { ...field, type } : field)),
    }));
  expect((await typed('number')).status).toBe(409);
  expect((await typed('client')).status).toBe(400);
  expect(await refOf()).toBe('R1');
  expect((await typed('choice')).status).toBe(200);
  expect((await typed('text')).status).toBe(200);
  expect(await refOf()).toBe('R1');

  /* Importer : d'abord ce que ça donnerait */
  const text = 'Nom;Montant;Autre\nPorte;1 250,50;x\nFenêtre;abc;\n';
  const importing = (write: boolean) =>
    send<ImportReport>('POST', `${root}/${id}/import`, { text, write });
  const count = async () => (await send<EntryPage>('GET', entries)).data.count;
  const start = await count();
  expect((await importing(false)).data).toMatchObject({
    added: 1,
    total: 2,
    problems: [{ line: 3, field: 'Montant' }],
  });
  expect(await count()).toBe(start);
  await importing(true);
  expect(await count()).toBe(start + 1);

  /* Éteint : plus rien ne répond, rien n'est perdu. Supprimé : tout part. */
  await send('PUT', `${definition}/enabled`, { enabled: false });
  expect((await send('GET', entries)).status).toBe(404);
  await send('PUT', `${definition}/enabled`, { enabled: true });
  expect(await count()).toBe(start + 1);
  expect((await send('DELETE', definition)).status).toBe(200);
  for (const table of ['custom_modules', 'custom_entries', 'custom_links'])
    expect(db().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
});
