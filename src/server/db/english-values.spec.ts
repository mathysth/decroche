import { DatabaseSync } from 'node:sqlite';

import { expect, it } from 'vitest';

import { toEnglishValues } from './english-values.js';

const TABLES = `
  CREATE TABLE lead_statuses (key TEXT PRIMARY KEY, role TEXT, label TEXT);
  CREATE TABLE leads (id INTEGER PRIMARY KEY, status TEXT, also_statuses TEXT, converted_from TEXT, source TEXT);
  CREATE TABLE lead_undo (snapshot_json TEXT);
  CREATE TABLE call_logs (outcome TEXT);
  CREATE TABLE lead_views (name TEXT, filters_json TEXT);
  CREATE TABLE claude_usage (purpose TEXT);
  CREATE TABLE discovery_searches (enrichments_json TEXT, progress TEXT, error TEXT);
  CREATE TABLE discovery_items (enrichments_json TEXT, mandatory_json TEXT, discovery_note TEXT, status_reason TEXT);
  INSERT INTO lead_statuses VALUES ('a_appeler', 'a_appeler', 'À appeler'), ('interesse', 'interesse', 'Chaud'),
    ('custom_1', 'libre', 'Site démo prêt');
  INSERT INTO leads VALUES (1, 'interesse', '["rappeler","custom_1"]', NULL, 'recherche : Des salles'),
    (2, 'custom_1', NULL, '["interesse"]', 'salon.csv');
  INSERT INTO lead_undo VALUES ('{"status":"interesse","alsoStatuses":"[\\"rappeler\\"]"}');
  INSERT INTO call_logs VALUES ('pas_de_reponse'), ('autre');
  INSERT INTO lead_views VALUES ('À appeler', '{"statuses":["a_appeler"],"sources":["recherche : Des salles"]}'),
    ('Interesse', '{"statuses":["interesse","custom_1"]}');
  INSERT INTO discovery_items VALUES
    ('{"avis_google":"4,6"}', '[{"criterion":"Correspond à la zone demandée (Lyon)"}]', 'Données ouvertes : Sirene', NULL),
    (NULL, NULL, 'Un studio sur les quais', 'Même établissement que « Alma » dans cette recherche');
  INSERT INTO discovery_searches VALUES
    (NULL, 'Objectif non atteint : 8 sur 25 (plus de nouveaux candidats). Essaie « Trouver d’autres prospects » ou élargis la zone.', NULL),
    (NULL, NULL, 'Plafond de la recherche atteint (3,00 $ dépensés sur 3,00 $). Relève le plafond de cette recherche sur sa page, puis relance-la.');
  INSERT INTO claude_usage VALUES ('recherche : plan'), ('module:competitors');
`;

it('renames the French values of a database from before, and only those', () => {
  const database = new DatabaseSync(':memory:');
  database.exec(TABLES);
  toEnglishValues(database);
  const all = (sql: string) =>
    database
      .prepare(sql)
      .all()
      .map((row) => Object.values(row));

  expect(all('SELECT * FROM lead_statuses ORDER BY key')).toEqual([
    ['custom_1', 'custom', 'Site démo prêt'],
    // Renamed by the team: their word stays
    ['interested', 'interested', 'Chaud'],
    ['to_call', 'to_call', 'To call'],
  ]);
  expect(all('SELECT * FROM leads')).toEqual([
    [1, 'interested', '["call_back","custom_1"]', null, 'search: Des salles'],
    [2, 'custom_1', null, '["interested"]', 'salon.csv'],
  ]);
  expect(all('SELECT * FROM lead_undo')).toEqual([
    ['{"status":"interested","alsoStatuses":"[\\"call_back\\"]"}'],
  ]);
  expect(all('SELECT * FROM call_logs')).toEqual([['no_answer'], ['other']]);
  expect(all('SELECT * FROM lead_views')).toEqual([
    ['To call', '{"statuses":["to_call"],"sources":["search: Des salles"]}'],
    ['Interesse', '{"statuses":["interested","custom_1"]}'],
  ]);
  expect(all('SELECT * FROM discovery_items')).toEqual([
    [
      '{"google_reviews":"4,6"}',
      '[{"criterion":"Matches the requested area (Lyon)"}]',
      'Open data: Sirene',
      null,
    ],
    [null, null, 'Un studio sur les quais', 'Same business as “Alma” in this search'],
  ]);
  expect(all('SELECT progress, error FROM discovery_searches')).toEqual([
    [
      'Target not reached: 8 of 25 (no new candidates left). Try “Find more” or widen the area.',
      null,
    ],
    [
      null,
      'Search cap reached (3,00 $ spent out of 3,00 $). Raise this search’s cap on its page, then restart it.',
    ],
  ]);
  expect(all('SELECT * FROM claude_usage')).toEqual([['search: plan'], ['module:competitors']]);
});
