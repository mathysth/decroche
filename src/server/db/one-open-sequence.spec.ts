/** “one-open-sequence” migration: a single open sequence per lead, without losing anything */
import { DatabaseSync } from 'node:sqlite';

import { expect, it } from 'vitest';

import { migrate } from './index.js';

it('keeps the most recent one and stops the others', () => {
  const database = new DatabaseSync(':memory:');
  migrate(database);
  // Back to just before the migration
  database.exec(
    "DROP INDEX email_sequences_one_open; DELETE FROM schema_migrations WHERE name = 'one-open-sequence';",
  );
  const now = '2026-12-01T00:00:00.000Z';
  database.exec(`
    INSERT INTO leads (id, status, source, created_at, updated_at) VALUES
      (1, 'to_call', 'test', '${now}', '${now}'), (2, 'to_call', 'test', '${now}', '${now}');
    INSERT INTO email_sequences (id, lead_id, status, created_at, updated_at) VALUES
      (1, 1, 'finished', '${now}', '${now}'), (2, 1, 'active', '${now}', '${now}'),
      (3, 1, 'pending_approval', '${now}', '${now}'), (4, 1, 'pending_approval', '${now}', '${now}'),
      (5, 1, 'stopped', '${now}', '${now}'), (6, 2, 'active', '${now}', '${now}');
    INSERT INTO outgoing_emails (sequence_id, lead_id, step, status, to_address, created_at, updated_at) VALUES
      (2, 1, 'email_after_call', 'sent', 'a@b.fr', '${now}', '${now}'),
      (2, 1, 'follow_up', 'scheduled', 'a@b.fr', '${now}', '${now}'),
      (3, 1, 'email_after_call', 'pending_approval', 'a@b.fr', '${now}', '${now}'),
      (4, 1, 'email_after_call', 'pending_approval', 'a@b.fr', '${now}', '${now}'),
      (6, 2, 'email_after_call', 'scheduled', 'c@d.fr', '${now}', '${now}');
  `);
  migrate(database);
  const statuses = (table: string) =>
    (database.prepare(`SELECT status FROM ${table} ORDER BY id`).all() as { status: string }[]).map(
      (row) => row.status,
    );
  expect(statuses('email_sequences')).toEqual([
    'finished',
    'stopped',
    'canceled',
    'pending_approval',
    'stopped',
    'active',
  ]);
  expect(statuses('outgoing_emails')).toEqual([
    'sent',
    'canceled',
    'canceled',
    'pending_approval',
    'scheduled',
  ]);
  expect(() =>
    database.exec(
      `INSERT INTO email_sequences (lead_id, status, created_at, updated_at) VALUES (1, 'active', '${now}', '${now}')`,
    ),
  ).toThrow('UNIQUE');
});
