import { DatabaseSync } from 'node:sqlite';

import { expect, it } from 'vitest';

import { hashOf } from './hash.js';
import { renameStatuses, statusesToEnglish } from './migrate-english.js';

it('renames the statuses a code quotes, sorts by or reads', () => {
  expect(renameStatuses(`role === 'interesse' ? "a_appeler" : x`)).toBe(
    `role === 'interested' ? "to_call" : x`,
  );
  expect(renameStatuses('const KIND = { interesse: 1, pas_interesse: 2,\n  rappeler: 3 };')).toBe(
    'const KIND = { interested: 1, not_interested: 2,\n  call_back: 3 };',
  );
  expect(renameStatuses('counts.pas_de_reponse + counts?.rappeler')).toBe(
    'counts.no_answer + counts?.call_back',
  );
});

it('renames them in a code kept in JSON', () => {
  const files = { 'pages/Main.vue': 'const KIND = {\n  interesse: "pas_interesse",\n};' };
  expect(JSON.parse(renameStatuses(JSON.stringify(files)))).toEqual({
    'pages/Main.vue': 'const KIND = {\n  interested: "not_interested",\n};',
  });
});

it('leaves words alone', () => {
  const text = `<p>Client intéressé, à rappeler : lundi. Il faut rappeler</p> 'Compte converti'`;
  expect(renameStatuses(text)).toBe(text);
});

it('converts every version, and still knows which modules are ours and unchanged', () => {
  const database = new DatabaseSync(':memory:');
  const old = { 'server.js': `role === 'interesse'` };
  const changed = { 'server.js': `role === 'interesse' // mine` };
  database.exec(`
    CREATE TABLE builder_apps (id TEXT PRIMARY KEY, files TEXT, shipped_hash TEXT);
    CREATE TABLE builder_versions (app_id TEXT, version INTEGER, files TEXT, built TEXT);
    CREATE TABLE builder_turns (id INTEGER PRIMARY KEY, before TEXT);
    CREATE TABLE builder_records (app_id TEXT, collection TEXT, data TEXT);
  `);
  const app = database.prepare('INSERT INTO builder_apps VALUES (?, ?, ?)');
  const version = database.prepare('INSERT INTO builder_versions VALUES (?, 1, ?, ?)');
  app.run('refusals', JSON.stringify(changed), hashOf(old));
  version.run('refusals', JSON.stringify(old), '{}');
  app.run('mine', JSON.stringify(old), null);

  statusesToEnglish(database);

  const [mine, refusals] = database
    .prepare('SELECT id, files, shipped_hash AS hash FROM builder_apps ORDER BY id')
    .all() as { files: string; hash: string | null }[];
  const live = database.prepare('SELECT files FROM builder_versions').get() as { files: string };
  expect(JSON.parse(live.files)).toEqual({ 'server.js': `role === 'interested'` });
  expect(refusals!.hash).toBe(hashOf(JSON.parse(live.files)));
  expect(JSON.parse(refusals!.files)).toEqual({ 'server.js': `role === 'interested' // mine` });
  expect(mine).toMatchObject({ hash: null });
  expect(JSON.parse(mine!.files)).toEqual({ 'server.js': `role === 'interested'` });
});
