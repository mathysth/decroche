/**
 * The statuses of clients are now named in English (src/server/db/english-values.ts). The modules written here quote
 * them in their code: it follows, in every version kept. Ours are then replaced by their new version, unless somebody
 * changed them (shipped.ts).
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

const NAMES = Object.keys(RENAMED_STATUSES).join('|');
/** Between quotes, which a code kept in JSON writes \\" */
const QUOTED = new RegExp(String.raw`(\\"|['"\x60])(${NAMES})\1`, 'g');
/** `{ interested: 1 }` and `counts.interested`: a code that sorts by status uses them as names too */
const KEY = new RegExp(String.raw`((?:[{,]|\\n|\n)\s*)(${NAMES})(?=\s*:)`, 'g');
const PROPERTY = new RegExp(String.raw`(?<=[\w)\]]\??\.)(${NAMES})\b`, 'g');
const englishOf = (name: string) => RENAMED_STATUSES[name as keyof typeof RENAMED_STATUSES];

export const renameStatuses = (code: string): string =>
  code
    .replace(QUOTED, (_, quote: string, name: string) => `${quote}${englishOf(name)}${quote}`)
    .replace(KEY, (_, before: string, name: string) => before + englishOf(name))
    .replace(PROPERTY, englishOf);

const hashOfJson = (files: string) => hashOf(JSON.parse(files) as AppFiles);

export function statusesToEnglish(database: DatabaseSync): void {
  const apps = database
    .prepare('SELECT id, files, shipped_hash AS shippedHash FROM builder_apps')
    .all() as { id: string; files: string; shippedHash: string | null }[];
  const versionsOf = database.prepare(
    'SELECT version, files, built FROM builder_versions WHERE app_id = ?',
  );
  const saveApp = database.prepare(
    'UPDATE builder_apps SET files = ?, shipped_hash = ? WHERE id = ?',
  );
  const saveVersion = database.prepare(
    'UPDATE builder_versions SET files = ?, built = ? WHERE app_id = ? AND version = ?',
  );
  for (const { id, files, shippedHash } of apps) {
    const versions = versionsOf.all(id) as { version: number; files: string; built: string }[];
    // Ours is still recognised as unchanged once renamed
    const original = [files, ...versions.map((version) => version.files)].find(
      (one) => shippedHash !== null && hashOfJson(one) === shippedHash,
    );
    saveApp.run(
      renameStatuses(files),
      original ? hashOfJson(renameStatuses(original)) : shippedHash,
      id,
    );
    for (const { version, files: written, built } of versions)
      saveVersion.run(renameStatuses(written), renameStatuses(built), id, version);
  }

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
