import type { AssistantTable } from '../../../sdk/server.js';

import { runningCollections, runningFiles } from './engine.js';

const ABOUT =
  'collection : la sorte de donnée (« jobs »). data : JSON, à lire avec json_extract ; les montants y sont en général en centimes (cents), les jours en AAAA-MM-JJ. client_id : le client concerné, ou NULL. Une donnée sur une vente porte son numéro dans saleId.';
/** La version en ligne, jamais le brouillon : c'est elle qui dit qui a le droit de voir */
const CARD = `json_extract(v.files, '$."module.json"')`;
const FRENCH = `json_extract(v.files, '$."locales/fr.json"')`;
/** Son nom en français, même quand il est écrit dans une autre langue */
const NAME = `COALESCE(
      (SELECT t.value FROM json_each(CASE WHEN json_valid(${FRENCH}) THEN ${FRENCH} ELSE '{}' END) t
        WHERE t.key = json_extract(${CARD}, '$.name')),
      json_extract(${CARD}, '$.name'), a.id)`;
const records = (admin: 0 | 1) => `SELECT r.id, r.app_id AS module,
    ${NAME} AS module_name,
    r.collection, r.lead_id AS client_id, r.data, r.created_at, r.updated_at
  FROM app.builder_records r JOIN app.builder_apps a ON a.id = r.app_id
    JOIN app.builder_versions v ON v.app_id = a.id AND v.version = a.live_version
  WHERE json_valid(${CARD})
    AND (COALESCE(json_extract(${CARD}, '$.adminOnly'), 0)
      OR COALESCE(json_extract(${CARD}, '$.collections."' || r.collection || '".read'), '') = 'admin') = ${admin}
    AND length(r.data) < 20000
    AND (r.lead_id IS NULL OR $MINE(r.lead_id))
    AND (r.sale_id IS NULL OR EXISTS (
      SELECT 1 FROM app.sales s WHERE s.id = r.sale_id AND $MINE(s.lead_id)))`;

/** « competitors.prices : … » : ce que les modules allumés disent de leurs données */
const described = (admin: boolean): string => {
  const lines = runningCollections(admin).map(
    ({ module, collection, about }) =>
      `module = '${module}', collection = '${collection}' : ${about}`,
  );
  return lines.length ? ` ${lines.join(' ; ')}.` : '';
};

const files = (admin: 0 | 1) => `SELECT f.id, f.module_id AS module,
    ${NAME} AS module_name,
    f.lead_id AS client_id, f.name, f.size, f.added_at
  FROM app.module_files f JOIN app.builder_apps a ON a.id = f.module_id
    JOIN app.builder_versions v ON v.app_id = a.id AND v.version = a.live_version
  WHERE json_valid(${CARD})
    AND COALESCE(json_extract(${CARD}, '$.adminOnly'), 0) = ${admin}
    AND (f.lead_id IS NULL OR $MINE(f.lead_id))`;
const describedFiles = (admin: boolean): string =>
  runningFiles(admin)
    .map(({ module, about }) => ` module = '${module}' : ${about}.`)
    .join('');

/** Les données des modules, pour l'assistant : mêmes droits que dans leurs pages */
export const tables = (): readonly AssistantTable[] => [
  {
    name: 'module_records',
    about: `module_records(id, module, module_name, collection, client_id, data, created_at, updated_at) : ce que gardent les modules. ${ABOUT}${described(false)}`,
    sql: records(0),
  },
  {
    name: 'admin_module_records',
    about: `admin_module_records, mêmes colonnes : ce que gardent les modules pour les administrateurs seulement.${described(true)}`,
    sql: records(1),
    adminOnly: true,
  },
  {
    name: 'module_files',
    about: `module_files(id, module, module_name, client_id, name, size, added_at) : les fichiers déposés dans les modules ; size en octets, client_id NULL pour toute l'équipe. Leur nom seulement, jamais leur contenu.${describedFiles(false)}`,
    sql: files(0),
  },
  {
    name: 'admin_module_files',
    about: `admin_module_files, mêmes colonnes : ceux des modules réservés aux administrateurs.${describedFiles(true)}`,
    sql: files(1),
    adminOnly: true,
  },
];
