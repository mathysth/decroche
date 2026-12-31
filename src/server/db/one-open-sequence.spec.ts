/** Migration « one-open-sequence » : une seule séquence ouverte par prospect, sans rien perdre */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-migration-'));
});

import { migrate } from './index.js';

it('garde la plus récente et arrête les autres', () => {
  const database = new DatabaseSync(':memory:');
  migrate(database);
  // Retour juste avant la migration
  database.exec(
    "DROP INDEX email_sequences_one_open; DELETE FROM schema_migrations WHERE name = 'one-open-sequence';",
  );
  const now = '2026-12-01T00:00:00.000Z';
  database.exec(`
    INSERT INTO leads (id, status, source, created_at, updated_at) VALUES
      (1, 'a_appeler', 'test', '${now}', '${now}'), (2, 'a_appeler', 'test', '${now}', '${now}');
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
