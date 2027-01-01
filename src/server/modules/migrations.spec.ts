import { DatabaseSync } from 'node:sqlite';

import { expect, it } from 'vitest';

import { keepEnabled } from './migrations.js';

function database(more = ''): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER); CREATE TABLE leads (id INTEGER);
    CREATE TABLE modules (id TEXT PRIMARY KEY, source TEXT, enabled INTEGER, updated_at TEXT); ${more}`);
  keepEnabled('places')(db);
  return db;
}
const enabledIn = (db: DatabaseSync) =>
  (db.prepare("SELECT enabled FROM modules WHERE id = 'places'").get() as { enabled: number })
    ?.enabled;

it('leaves a module off on a new database', () => {
  expect(enabledIn(database())).toBeUndefined();
});

it('keeps it on where the application is already in use', () => {
  expect(enabledIn(database('INSERT INTO users VALUES (1);'))).toBe(1);
  expect(enabledIn(database('INSERT INTO leads VALUES (1);'))).toBe(1);
});

it('doesn’t turn back on what an administrator turned off', () => {
  const db = database(
    "INSERT INTO users VALUES (1); INSERT INTO modules VALUES ('places', 'code', 0, '');",
  );
  expect(enabledIn(db)).toBe(0);
});
