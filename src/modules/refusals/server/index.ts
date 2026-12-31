/**
 * Module Refus : garde et range les raisons de chaque « non », et reformule les notes de suivi. Ses
 * tables viennent des migrations du noyau, d'avant qu'il soit un module.
 */
import { defineServerModule, watchActivity } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { RECONTACT_SYSTEM, REFUSAL_REASON_SYSTEM, REFUSAL_SYNTHESIS_SYSTEM } from './logic.js';
import { isReading, recordRefusal } from './refusals.js';
import { leadRoutes, routes } from './routes.js';
import { deleteReason, markInterruptedReasons } from './store.js';

export default defineServerModule({
  manifest,
  routes,
  leadRoutes,
  migrations: [
    // « Annuler » gardait les raisons notées dans un champ du noyau
    `UPDATE lead_undo
       SET snapshot_json = json_remove(
         json_set(snapshot_json, '$.refused',
           json_object('refusals', json(json_extract(snapshot_json, '$.refusalIds')))),
         '$.refusalIds')
       WHERE json_valid(snapshot_json) AND json_array_length(snapshot_json, '$.refusalIds') > 0`,
  ],
  lead: {
    refused: (refusal) => {
      const id = recordRefusal(refusal);
      return id === null ? null : [id];
    },
    unrefused: (ids) => (ids as number[]).forEach(deleteReason),
  },
  start: () => watchActivity('lecture des refus', isReading),
  // Reformulations interrompues par l'arrêt : relançables depuis la fiche ou la page « Refus »
  resume: markInterruptedReasons,
  ai: {
    steps: [
      {
        id: 'refusal_reason',
        language: 'fr',
        base: REFUSAL_REASON_SYSTEM,
        moment: 'read',
        label: 'Comprendre un refus',
        text: 'Elle résume ta note en une phrase et la range avec les refus du même genre.',
        example: 'Quand c’est une question de prix, garde le montant cité.',
      },
      {
        id: 'refusal_synthesis',
        language: 'fr',
        base: REFUSAL_SYNTHESIS_SYSTEM,
        moment: 'review',
        label: 'Résumer les refus',
        text: 'Ce qui revient souvent, ce que ça dit de tes clients, et des idées pour le produit.',
        example: 'Termine par trois choses à changer.',
      },
      {
        id: 'recontact_email',
        language: 'fr',
        base: RECONTACT_SYSTEM,
        moment: 'write',
        label: 'Revenir après un refus',
        text: 'Un e-mail court qui rappelle ce qui bloquait et dit ce qui a changé.',
        example: 'Commence par ce qui a changé.',
      },
    ],
    tables: [
      {
        name: 'refusals',
        about:
          'refusals(id, client_id, refused_at, summary, quote, themes) : pourquoi ils ont dit non, résumé. themes : noms séparés par une virgule.',
        sql: `SELECT r.id, r.lead_id AS client_id, r.refused_at, r.summary, r.quote,
      (SELECT group_concat(t.label, ', ') FROM app.refusal_reason_themes x JOIN app.refusal_themes t ON t.id = x.theme_id WHERE x.reason_id = r.id) AS themes
      FROM app.refusal_reasons r
      WHERE $MINE(r.lead_id) AND NOT EXISTS (SELECT 1 FROM app.call_logs c WHERE c.id = r.call_id AND c.include_in_ai = 0)
        AND NOT EXISTS (SELECT 1 FROM app.lead_events e WHERE e.id = r.event_id AND e.include_in_ai = 0)`,
        adminOnly: true,
      },
    ],
  },
});
