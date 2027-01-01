/**
 * Décroche first stored its values in French (`a_appeler`, `interesse`…). They are now in English, like the code. This
 * renames them in a database from before; a new one goes through it too, since the first migrations still create them.
 */
import type { DatabaseSync } from 'node:sqlite';

/** Base statuses, as written in clients, views, calls and the code of modules */
export const RENAMED_STATUSES = {
  a_appeler: 'to_call',
  pas_de_reponse: 'no_answer',
  rappeler: 'call_back',
  interesse: 'interested',
  lien_envoye: 'emailed',
  converti: 'converted',
  pas_interesse: 'not_interested',
  ne_plus_contacter: 'do_not_contact',
} as const;

/** Starting names of statuses and views. One that somebody typed stays as it is. */
const RENAMED_LABELS = {
  'À appeler': 'To call',
  'Appelé (pas de réponse)': 'Called (no answer)',
  'Rappeler le…': 'Call back on…',
  Intéressé: 'Interested',
  'Contacté par e-mail': 'Contacted by email',
  'Client converti': 'Converted client',
  'Pas intéressé': 'Not interested',
  'Ne plus contacter': 'Do not contact',
  'Aujourd’hui': 'Today',
  'E-mail à envoyer': 'Email to send',
  'En attente': 'Waiting',
  'Réponse reçue': 'Reply received',
  Tous: 'All',
} as const;

/** What each AI call was for, in the costs */
const RENAMED_PURPOSES = {
  textes: 'texts',
  'recherche : plan': 'search: plan',
  'recherche : demande': 'search: request',
  'recherche : découverte': 'search: discovery',
  'recherche : vérification': 'search: verification',
  'recherche clients': 'client search',
  'apprentissages : consignes': 'learning: instructions',
  'notes : reformulation': 'notes: rewording',
  'refus : reformulation': 'refusals: rewording',
  'refus : synthèse': 'refusals: summary',
  'concurrent : lecture du site': 'competitor: reading the website',
  'concurrent : prix affichés': 'competitor: displayed prices',
  'concurrent : signaux sur le web': 'competitor: signals on the web',
} as const;

const SOURCE = 'recherche : ';

export function toEnglishValues(database: DatabaseSync): void {
  const rename = (table: string, column: string, names: Readonly<Record<string, string>>) => {
    const update = database.prepare(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`);
    for (const [before, after] of Object.entries(names)) update.run(after, before);
  };
  /** In a JSON text, between its quotes */
  const renameInside = (table: string, column: string, names: Readonly<Record<string, string>>) => {
    const update = database.prepare(
      `UPDATE ${table} SET ${column} = replace(${column}, ?, ?) WHERE instr(${column}, ?) > 0`,
    );
    for (const [before, after] of Object.entries(names))
      update.run(`"${before}"`, `"${after}"`, `"${before}"`);
  };

  rename('lead_statuses', 'key', RENAMED_STATUSES);
  rename('lead_statuses', 'role', { ...RENAMED_STATUSES, libre: 'custom' });
  rename('lead_statuses', 'label', RENAMED_LABELS);
  rename('leads', 'status', RENAMED_STATUSES);
  rename('leads', 'source', { manuel: 'manual' });
  renameInside('leads', 'also_statuses', RENAMED_STATUSES);
  renameInside('leads', 'converted_from', RENAMED_STATUSES);
  renameInside('lead_undo', 'snapshot_json', RENAMED_STATUSES);
  rename('call_logs', 'outcome', { ...RENAMED_STATUSES, autre: 'other' });
  rename('lead_views', 'name', RENAMED_LABELS);
  renameInside('lead_views', 'filters_json', { ...RENAMED_STATUSES, manuel: 'manual' });
  rename('claude_usage', 'purpose', RENAMED_PURPOSES);
  // The column every search fills, asked for in the plan and answered for each company
  for (const table of ['discovery_searches', 'discovery_items'])
    renameInside(table, 'enrichments_json', { avis_google: 'google_reviews' });

  // Where a client comes from: “search: <what was asked>”, also in the filters of views
  for (const before of [SOURCE, SOURCE.replace(' :', ':')]) {
    database
      .prepare('UPDATE leads SET source = ? || substr(source, ?) WHERE substr(source, 1, ?) = ?')
      .run('search: ', before.length + 1, before.length, before);
    database
      .prepare(
        'UPDATE lead_views SET filters_json = replace(filters_json, ?, ?) WHERE instr(filters_json, ?) > 0',
      )
      .run(`"${before}`, '"search: ', `"${before}`);
  }
}
