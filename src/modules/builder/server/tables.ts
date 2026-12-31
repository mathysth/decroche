import type { AssistantTable } from '../../../sdk/server.js';

/** Les données des modules écrits ici, pour l'assistant : mêmes droits que dans leurs pages */
export const tables: readonly AssistantTable[] = [
  {
    name: 'module_records',
    about:
      'module_records(id, module, module_name, collection, client_id, data, created_at, updated_at) : ce que gardent les modules faits par l’équipe. collection : la sorte de donnée (« jobs »). data : JSON, à lire avec json_extract ; les montants y sont en général en centimes (cents), les jours en AAAA-MM-JJ. client_id : le client concerné, ou NULL.',
    sql: `SELECT r.id, r.app_id AS module, COALESCE(json_extract(json_extract(a.files, '$."module.json"'), '$.name'), a.id) AS module_name,
        r.collection, r.lead_id AS client_id, r.data, r.created_at, r.updated_at
      FROM app.builder_records r JOIN app.builder_apps a ON a.id = r.app_id
      WHERE a.live_version IS NOT NULL AND json_valid(json_extract(a.files, '$."module.json"'))
        AND length(r.data) < 20000
        AND (r.lead_id IS NULL OR $MINE(r.lead_id))`,
  },
];
