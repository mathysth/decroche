/**
 * The statuses of clients are now named in English (src/server/db/english-values.ts). The modules written here quote
 * them in their code: it follows. Ours, as long as nobody changed them, will be replaced by their new version, which
 * recognises the old one by its files (shipped.ts): they are left alone.
 */
import type { DatabaseSync } from 'node:sqlite';

import { RENAMED_STATUSES } from '../../../sdk/server.js';

import type { AppFiles } from '../shared/app.js';
import { hashOf } from './hash.js';

/** Starting reasons for refusal, kept in the language of the code and translated on screen */
const RENAMED_REASONS: Readonly<Record<string, string>> = {
  'Déjà équipé d’un autre outil': 'Already uses another tool',
  'Ne veut pas de réservation en ligne': 'Doesn’t want online booking',
  'Paiement en ligne ou commission': 'Online payment or commission',
  'Prix, budget': 'Price, budget',
  'Trop petit, peu de volume': 'Too small, low volume',
  'Habitudes : téléphone, bouche-à-oreille': 'Habits: phone, word of mouth',
  'Pas le décideur': 'Not the decision-maker',
  'Fermeture ou changement d’activité': 'Closing or changing activity',
  'Pas le moment': 'Not the right time',
  Autre: 'Other',
};

/** Between quotes, which a code kept in JSON writes \" */
const QUOTED = new RegExp(
  String.raw`(\\"|['"\x60])(${Object.keys(RENAMED_STATUSES).join('|')})\1`,
  'g',
);
export const renameStatuses = (code: string): string =>
  code.replace(
    QUOTED,
    (_, quote: string, name: keyof typeof RENAMED_STATUSES) =>
      `${quote}${RENAMED_STATUSES[name]}${quote}`,
  );

interface FilesRow {
  files: string;
  shippedHash: string | null;
}

export function statusesToEnglish(database: DatabaseSync): void {
  const ours = ({ files, shippedHash }: FilesRow) =>
    shippedHash !== null && hashOf(JSON.parse(files) as AppFiles) === shippedHash;

  const saveApp = database.prepare('UPDATE builder_apps SET files = ? WHERE id = ?');
  const apps = database
    .prepare('SELECT id, files, shipped_hash AS shippedHash FROM builder_apps')
    .all() as unknown as (FilesRow & { id: string })[];
  for (const row of apps) if (!ours(row)) saveApp.run(renameStatuses(row.files), row.id);

  const saveVersion = database.prepare(
    'UPDATE builder_versions SET files = ?, built = ? WHERE app_id = ? AND version = ?',
  );
  const versions = database
    .prepare(
      `SELECT v.app_id AS appId, v.version, v.files, v.built, a.shipped_hash AS shippedHash
       FROM builder_versions v JOIN builder_apps a ON a.id = v.app_id`,
    )
    .all() as unknown as (FilesRow & { appId: string; version: number; built: string })[];
  for (const row of versions)
    if (!ours(row))
      saveVersion.run(renameStatuses(row.files), renameStatuses(row.built), row.appId, row.version);

  const saveTurn = database.prepare('UPDATE builder_turns SET before = ? WHERE id = ?');
  const turns = database.prepare('SELECT id, before FROM builder_turns').all() as {
    id: number;
    before: string;
  }[];
  for (const { id, before } of turns) saveTurn.run(renameStatuses(before), id);

  const saveReason = database.prepare(
    `UPDATE builder_records SET data = json_set(data, '$.label', ?)
     WHERE app_id = 'refusals' AND collection = 'reasons' AND json_extract(data, '$.label') = ?`,
  );
  for (const [before, after] of Object.entries(RENAMED_REASONS)) saveReason.run(after, before);
}
