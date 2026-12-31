import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import {
  isModuleActive,
  accountOptions,
  assertLeadAccess,
  assertLeadsAccess,
  getLeadRow,
  leadHistory,
  leadRecord,
  listProducts,
  listStatuses,
  NotFoundError,
  salesPlanText,
  salesPlanValuesText,
  statusLabel,
  toSummary,
} from '../../../sdk/server.js';

import {
  ADMIN_ACTIONS,
  clientIdsOf,
  ProposalSchema,
  type AssistantAction,
} from '../shared/assistant.js';

const Label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .describe(
    'Ce que tu regardes, montré à la personne pendant qu’elle attend, dans sa langue : « Les appels de la semaine »',
  );
export const QuerySchema = z.object({ label: Label, sql: z.string().min(1).max(8000) });
export const ReadClientSchema = z.object({ id: z.number().int().positive() });

function schemaOf(schema: z.ZodType): Anthropic.Tool.InputSchema {
  const json = z.toJSONSchema(schema, { io: 'input' });
  delete json.$schema;
  return json as Anthropic.Tool.InputSchema;
}

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'query_data',
    description:
      'Lit les données de l’application avec une requête SQLite (SELECT ou WITH). Renvoie les colonnes et 300 lignes au plus.',
    input_schema: schemaOf(QuerySchema),
  },
  {
    name: 'read_client',
    description:
      'Toute la fiche d’un client : coordonnées, salles et tarifs, ce qu’on veut lui vendre, et les derniers appels, notes et e-mails.',
    input_schema: schemaOf(ReadClientSchema),
  },
  {
    name: 'propose_actions',
    description:
      'Affiche des actions prêtes à faire. Rien ne change avant que la personne clique. Un seul appel par réponse, avec toutes les actions.',
    input_schema: schemaOf(ProposalSchema),
  },
];

export function readClient(id: number): string {
  assertLeadAccess(id);
  const row = getLeadRow(id);
  const lead = toSummary(row);
  const products = listProducts();
  const sheet = {
    ...lead,
    status: statusLabel(lead.status),
    photo: undefined,
    memo: row.notes,
    toSell: lead.salesPlan
      ? [salesPlanText(lead.salesPlan, products), salesPlanValuesText(lead.salesPlan, products)]
          .filter(Boolean)
          .join('. ')
      : null,
    record: JSON.parse(
      JSON.stringify(leadRecord(row), (key, value: unknown) =>
        /photoUrls$/i.test(key) ? undefined : value,
      ),
    ) as unknown,
    history: leadHistory(id, 40),
  };
  return JSON.stringify(sheet).slice(0, 40_000);
}

/** Vérifie ce que l'IA propose avant de l'afficher : une action impossible lui revient, avec la raison */
export function checkActions(input: unknown, admin: boolean): AssistantAction[] {
  const parsed = ProposalSchema.safeParse(input);
  if (!parsed.success)
    throw new Error(
      parsed.error.issues
        .slice(0, 6)
        .map((issue) => `${issue.path.join('.')} : ${issue.message}`)
        .join(' ; '),
    );
  const { actions } = parsed.data;
  const productIds = new Set(listProducts().map(({ id }) => id));
  const statuses = listStatuses();
  for (const action of actions) {
    if (!admin && ADMIN_ACTIONS.includes(action.type))
      throw new Error(`${action.type} est réservé aux administrateurs.`);
    for (const id of clientIdsOf(action)) {
      try {
        assertLeadsAccess([id]);
        getLeadRow(id);
      } catch (error) {
        if (error instanceof NotFoundError) throw new Error(`Aucun client n° ${id}.`);
        throw error;
      }
    }
    if (action.type === 'add_expense' && !isModuleActive('expenses'))
      throw new Error('Le module Dépenses est éteint : dis-le, sans proposer l’action.');
    if (action.type === 'find_clients' && !isModuleActive('find'))
      throw new Error('Le module Trouver est éteint : dis-le, sans proposer l’action.');
    if (action.type === 'set_status') {
      const status = statuses.find(({ key }) => key === action.status);
      if (!status) throw new Error(`Statut inconnu : ${action.status}.`);
      if (status.role === 'ne_plus_contacter')
        throw new Error('Pour « ne plus contacter », prends do_not_contact.');
    }
    if (action.type === 'plan_products') {
      const unknown = [...action.add, ...action.remove].find((id) => !productIds.has(id));
      if (unknown) throw new Error(`Aucun produit n° ${unknown}.`);
    }
    if (action.type === 'assign' && action.personId !== null) {
      const { personId } = action;
      if (!accountOptions().some(({ id }) => id === personId))
        throw new Error(`Personne n° ${personId} dans l’équipe.`);
    }
    if (
      action.type === 'create_clients' &&
      action.clients.some(
        ({ name, website, email, phone }) => !name && !website && !email && !phone,
      )
    )
      throw new Error('Chaque fiche a besoin d’un nom, d’un site, d’un e-mail ou d’un téléphone.');
  }
  return actions;
}
