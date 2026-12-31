/**
 * L'assistant : une conversation avec l'IA sur toutes les données de l'application. Il lit tout seul ; ce qu'il veut
 * changer, il le propose, et rien ne se passe avant un clic. L'interface fait alors chaque action avec la session de la
 * personne, par les mêmes routes que les boutons.
 */
import { z } from 'zod';

import {
  BILLINGS,
  CALL_OUTCOMES,
  SALE_STATUSES,
  type ModuleActionField,
} from '../../../sdk/shared.js';

export const QUESTION_MAX = 6000;
/** Actions proposées dans une même réponse */
export const MAX_ACTIONS = 12;

const Id = z.number().int().positive();
const Clients = z.array(Id).min(1).max(300).describe('Numéros des clients (clients.id)');
const Moment = z.iso
  .datetime({ offset: true })
  .describe('Date et heure ISO avec décalage, ex. 2026-12-29T10:00:00+01:00');
const Day = z.iso.date().describe('AAAA-MM-JJ');
const text = (max: number) => z.string().trim().min(1).max(max);
const Cents = z.number().int().min(0).max(100_000_000);

export const AssistantActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_clients').describe('Créer une ou plusieurs fiches client'),
    clients: z
      .array(
        z.object({
          name: text(200).optional(),
          website: text(500).optional(),
          email: text(300).optional(),
          phone: text(60).optional(),
          city: text(200).optional(),
          notes: text(5000).optional(),
        }),
      )
      .min(1)
      .max(100),
    readWebsites: z
      .boolean()
      .describe('Lire leur site et remplir leur fiche (coûte un peu d’IA par client)'),
  }),
  z.object({
    type: z.literal('update_client').describe('Corriger les coordonnées ou le mémo d’un client'),
    clientId: Id,
    name: text(120).optional(),
    website: text(300).optional(),
    phone: text(160).optional(),
    city: text(120).optional(),
    notes: text(5000).optional().describe('Remplace le mémo entier (clients.notes)'),
    addEmail: text(254).optional().describe('Adresse à ajouter, les autres restent'),
  }),
  z.object({
    type: z.literal('set_status').describe('Changer le statut'),
    clientIds: Clients,
    status: text(40).describe('Clé du statut (statuses.key)'),
    note: text(4000).optional().describe('Pourquoi, pour l’équipe'),
  }),
  z.object({
    type: z.literal('schedule').describe('Prévoir ou retirer un appel ou un e-mail à faire'),
    clientIds: Clients,
    what: z.enum(['call', 'email']),
    at: Moment.nullable().describe('null : retirer ce qui était prévu'),
  }),
  z.object({
    type: z.literal('log_call').describe('Noter un appel déjà passé'),
    clientId: Id,
    outcome: z.enum(CALL_OUTCOMES),
    note: text(4000).optional(),
    callbackAt: Moment.optional(),
  }),
  z.object({
    type: z.literal('add_note').describe('Ajouter une note interne'),
    clientIds: Clients,
    text: text(5000),
  }),
  z.object({
    type: z.literal('tag').describe('Mettre ou retirer des tags ; un tag inconnu est créé'),
    clientIds: Clients,
    add: z.array(text(40)).max(10),
    remove: z.array(text(40)).max(10),
  }),
  z.object({
    type: z.literal('plan_products').describe('Changer ce qu’on compte leur vendre'),
    clientIds: Clients,
    add: z.array(Id).max(20).describe('products.id'),
    remove: z.array(Id).max(20).describe('products.id'),
  }),
  z.object({
    type: z.literal('assign').describe('Confier des clients à quelqu’un (administrateur)'),
    clientIds: Clients,
    personId: Id.nullable().describe('people.id ; null : à personne'),
  }),
  z.object({
    type: z.literal('save_list').describe('Garder une liste de clients, à ouvrir et à appeler'),
    name: text(60),
    clients: z
      .array(z.object({ id: Id, reason: z.string().trim().max(250) }))
      .min(1)
      .max(500),
  }),
  z.object({
    type: z.literal('write_email').describe('Écrire un e-mail ; il attend dans la conversation'),
    clientId: Id,
    instruction: text(2000).describe('Ce que l’e-mail doit dire, avec tous les faits utiles'),
  }),
  z.object({
    type: z.literal('read_websites').describe('Lire leur site et refaire leur fiche'),
    clientIds: Clients,
  }),
  z.object({
    type: z.literal('do_not_contact').describe('Ne plus jamais contacter ce client'),
    clientId: Id,
    reason: text(300),
  }),
  z.object({
    type: z.literal('find_clients').describe('Préparer une recherche de nouveaux clients'),
    request: text(2000).describe('Quel genre de lieu, où, ce qui compte'),
    count: z.number().int().min(1).max(100),
  }),
  z.object({
    type: z.literal('add_sale').describe('Noter une vente ou une proposition'),
    clientId: Id,
    status: z.enum(SALE_STATUSES),
    soldOn: Day.nullable(),
    depositPercent: z.number().int().min(0).max(100),
    lines: z
      .array(
        z.object({
          productId: Id.nullable(),
          label: text(500),
          description: text(2000).nullable(),
          amountCents: Cents,
          billing: z.enum(BILLINGS),
        }),
      )
      .min(1)
      .max(20),
    notes: text(5000).nullable(),
  }),
  z.object({
    type: z.literal('module').describe('Une action d’un module, parmi celles des consignes'),
    module: z.string().min(1).max(60),
    action: z.string().min(1).max(60),
    input: z
      .record(z.string().max(60), z.union([z.string().max(20_000), z.number(), z.boolean()]))
      .describe('Ses valeurs, par leur nom'),
  }),
  z.object({
    type: z.literal('add_product').describe('Ajouter un produit au catalogue (administrateur)'),
    name: text(200),
    description: text(2000).nullable(),
    priceMinCents: Cents.nullable(),
    priceMaxCents: Cents.nullable().describe('null : prix fixe, celui de priceMinCents'),
    billing: z.enum(BILLINGS),
  }),
]);
/** Ce que l'IA écrit */
export type RawAction = z.infer<typeof AssistantActionSchema>;
/** Une action d'un module telle qu'elle se lit avant le clic : les vraies valeurs, avec les mots du module */
export interface ModuleCard {
  label: string;
  values: {
    label: string;
    value: string | number | boolean;
    format?: ModuleActionField['format'] | 'choice';
  }[];
  to?: string;
}
export type AssistantAction =
  | Exclude<RawAction, { type: 'module' }>
  | (Extract<RawAction, { type: 'module' }> & { card: ModuleCard });
export const ProposalSchema = z.object({
  actions: z.array(AssistantActionSchema).min(1).max(MAX_ACTIONS),
});

/** Réservées aux administrateurs, comme leurs pages */
export const ADMIN_ACTIONS: readonly AssistantAction['type'][] = ['assign', 'add_product'];

export function clientIdsOf(action: RawAction): number[] {
  if ('clientIds' in action) return action.clientIds;
  if ('clientId' in action) return [action.clientId];
  return action.type === 'save_list' ? action.clients.map(({ id }) => id) : [];
}

export const ACTION_STATES = ['proposed', 'done', 'failed', 'dismissed'] as const;
export type ActionState = (typeof ACTION_STATES)[number];
export interface ProposedAction {
  action: AssistantAction;
  state: ActionState;
  /** Ce que ça a donné, ou pourquoi ça n'a pas marché */
  outcome?: string;
  /** Où voir le résultat, dans l'application */
  to?: string;
}

export type TurnState = 'running' | 'done' | 'stopped' | 'failed';
export interface AssistantTurn {
  id: number;
  question: string;
  answer: string;
  /** Ce qu'il a regardé, en quelques mots */
  steps: string[];
  actions: ProposedAction[];
  state: TurnState;
  error: string | null;
  costUsd: number;
  createdAt: string;
}
export interface AssistantConversation {
  id: number;
  title: string;
  updatedAt: string;
}
export interface AssistantConversationDetail extends AssistantConversation {
  turns: AssistantTurn[];
}

/** Ce que le serveur envoie au fil de la réponse */
export type AssistantEvent =
  | { type: 'start'; turnId: number }
  | { type: 'text'; text: string }
  | { type: 'step'; label: string }
  | { type: 'actions'; actions: ProposedAction[] }
  | { type: 'end'; turn: AssistantTurn };

/** Un client cité dans une réponse : [[12|Péniche Amarante]] */
export const CLIENT_REF = /\[\[(\d+)\|([^\]|]+)\]\]/g;
/** Pendant l'écriture, un client à moitié écrit ne se montre pas encore */
export const withoutHalfRef = (value: string): string => value.replace(/\[(?:\[[^\]]*\]?)?$/, '');
