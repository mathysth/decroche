import type { AssistantTable } from '../../../sdk/server.js';

/**
 * Une table pour tous les modules, au même droit que l'interface : `$ME(0)` n'est vrai que pour un administrateur. Les
 * champs y portent leur nom et les choix leur réponse, pas leur identifiant.
 */
export const table: AssistantTable = {
  name: 'custom_entries',
  about:
    'custom_entries(id, list, title, client_id, people, fields, created_at, updated_at) : ce que l’équipe suit dans ses modules sur mesure. list : nom du module (« Chantiers »). fields : JSON, valeur par nom de champ ; un champ de type montant y est en centimes, une date est AAAA-MM-JJ, 1 vaut oui. client_id : le client concerné, people : les personnes choisies.',
  sql: `SELECT e.id, json_extract(m.definition, '$.name') AS list, e.title,
      (SELECT l.lead_id FROM app.custom_links l WHERE l.entry_id = e.id AND l.lead_id IS NOT NULL AND $MINE(l.lead_id) LIMIT 1) AS client_id,
      (SELECT group_concat(u.name, ', ') FROM app.custom_links l JOIN app.users u ON u.id = l.user_id WHERE l.entry_id = e.id) AS people,
      (SELECT json_group_object(json_extract(f.value, '$.label'), COALESCE(
          (SELECT json_extract(c.value, '$.label') FROM json_each(f.value, '$.choices') c
            WHERE json_extract(c.value, '$.id') = json_extract(e.data, '$.' || json_extract(f.value, '$.id'))),
          json_extract(e.data, '$.' || json_extract(f.value, '$.id'))))
        FROM json_each(m.definition, '$.fields') f
        WHERE json_extract(f.value, '$.removed') IS NULL
          AND json_extract(e.data, '$.' || json_extract(f.value, '$.id')) IS NOT NULL) AS fields,
      e.created_at, e.updated_at
    FROM app.custom_entries e JOIN app.custom_modules m ON m.id = e.module_id
    WHERE m.enabled = 1 AND e.deleted_at IS NULL
      AND ($ME(0) OR NOT EXISTS (SELECT 1 FROM app.custom_links l
        WHERE l.entry_id = e.id AND l.user_id IS NULL AND (l.lead_id IS NULL OR NOT ($MINE(l.lead_id)))))
      AND (json_extract(m.definition, '$.access') = 'team' OR $ME(e.created_by)
        OR EXISTS (SELECT 1 FROM app.custom_links l WHERE l.entry_id = e.id AND $ME(l.user_id)))`,
};
