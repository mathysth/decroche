import type { AssistantTable } from '../../../sdk/server.js';

import { runningCollections } from './engine.js';

const ABOUT =
  'collection : la sorte de donnée (« jobs »). data : JSON, à lire avec json_extract ; les montants y sont en général en centimes (cents), les jours en AAAA-MM-JJ. client_id : le client concerné, ou NULL.';
/** La version en ligne, jamais le brouillon : c'est elle qui dit qui a le droit de voir */
const CARD = `json_extract(v.files, '$."module.json"')`;
const records = (admin: 0 | 1) => `SELECT r.id, r.app_id AS module,
    COALESCE(json_extract(${CARD}, '$.name'), a.id) AS module_name,
    r.collection, r.lead_id AS client_id, r.data, r.created_at, r.updated_at
  FROM app.builder_records r JOIN app.builder_apps a ON a.id = r.app_id
    JOIN app.builder_versions v ON v.app_id = a.id AND v.version = a.live_version
  WHERE json_valid(${CARD})
    AND COALESCE(json_extract(${CARD}, '$.adminOnly'), 0) = ${admin}
    AND length(r.data) < 20000
    AND (r.lead_id IS NULL OR $MINE(r.lead_id))`;

/** « competitors.prices : … » : ce que les modules allumés disent de leurs données */
const described = (admin: boolean): string => {
  const lines = runningCollections(admin).map(
    ({ module, collection, about }) =>
      `module = '${module}', collection = '${collection}' : ${about}`,
  );
  return lines.length ? ` ${lines.join(' ; ')}.` : '';
};

/** Les données des modules, pour l'assistant : mêmes droits que dans leurs pages */
export const tables = (): readonly AssistantTable[] => [
  {
    name: 'module_records',
    about: `module_records(id, module, module_name, collection, client_id, data, created_at, updated_at) : ce que gardent les modules. ${ABOUT}${described(false)}`,
    sql: records(0),
  },
  {
    name: 'admin_module_records',
    about: `admin_module_records, mêmes colonnes : ce que gardent les modules réservés aux administrateurs.${described(true)}`,
    sql: records(1),
    adminOnly: true,
  },
];
