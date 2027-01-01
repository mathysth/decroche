import type { AssistantTable } from '../../../sdk/server.js';

import { runningCollections, runningFiles } from './engine.js';

const ABOUT =
  'collection: the kind of record (“jobs”). data: JSON, to be read with json_extract; amounts in it are usually in cents, days in YYYY-MM-DD format. client_id: the client it is about, or NULL. A record about a sale has the sale’s number in saleId.';
/** The live version, never the draft: it is what says who has the right to see */
const CARD = `json_extract(v.files, '$."module.json"')`;
const NAME = `COALESCE(json_extract(${CARD}, '$.name'), a.id)`;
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

/** “competitors.prices : …”: what the enabled modules say about their data */
const described = (admin: boolean): string => {
  const lines = runningCollections(admin).map(
    ({ module, collection, about }) =>
      `module = '${module}', collection = '${collection}' : ${about}`,
  );
  return lines.length ? ` ${lines.join('; ')}.` : '';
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

/** Module data, for the assistant: same rights as in their pages */
export const tables = (): readonly AssistantTable[] => [
  {
    name: 'module_records',
    about: `module_records(id, module, module_name, collection, client_id, data, created_at, updated_at): what modules keep. ${ABOUT}${described(false)}`,
    sql: records(0),
  },
  {
    name: 'admin_module_records',
    about: `admin_module_records, same columns: what modules keep for administrators only.${described(true)}`,
    sql: records(1),
    adminOnly: true,
  },
  {
    name: 'module_files',
    about: `module_files(id, module, module_name, client_id, name, size, added_at): the files uploaded to modules; size in bytes, client_id NULL for the whole team. Only their names, never their contents.${describedFiles(false)}`,
    sql: files(0),
  },
  {
    name: 'admin_module_files',
    about: `admin_module_files, same columns: those of the modules for administrators only.${describedFiles(true)}`,
    sql: files(1),
    adminOnly: true,
  },
];
