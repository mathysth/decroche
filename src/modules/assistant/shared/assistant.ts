/**
 * The assistant: a conversation with the AI about all the application's data. It reads on its own; what it wants to
 * change, it proposes, and nothing happens before a click. The UI then performs each action with the person's session,
 * through the same routes as the buttons.
 */
import { z } from 'zod';

import {
  BILLINGS,
  CALL_OUTCOMES,
  SALE_STATUSES,
  type ModuleActionField,
} from '../../../sdk/shared.js';

export const QUESTION_MAX = 6000;
/** Actions proposed in a single answer */
export const MAX_ACTIONS = 12;

const Id = z.number().int().positive();
const Clients = z.array(Id).min(1).max(300).describe('Client numbers (clients.id)');
const Moment = z.iso
  .datetime({ offset: true })
  .describe('ISO date and time with offset, e.g. 2026-12-29T10:00:00+01:00');
const Day = z.iso.date().describe('YYYY-MM-DD');
const text = (max: number) => z.string().trim().min(1).max(max);
const Cents = z.number().int().min(0).max(100_000_000);

export const AssistantActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_clients').describe('Create one or more client records'),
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
      .describe('Read their website and fill in their record (costs a little AI per client)'),
  }),
  z.object({
    type: z.literal('update_client').describe('Correct a client’s contact details or memo'),
    clientId: Id,
    name: text(120).optional(),
    website: text(300).optional(),
    phone: text(160).optional(),
    city: text(120).optional(),
    notes: text(5000).optional().describe('Replaces the whole memo (clients.notes)'),
    addEmail: text(254).optional().describe('Address to add, the others stay'),
  }),
  z.object({
    type: z.literal('set_status').describe('Change status'),
    clientIds: Clients,
    status: text(40).describe('Status key (statuses.key)'),
    note: text(4000).optional().describe('Why, for the team'),
  }),
  z.object({
    type: z.literal('schedule').describe('Schedule or remove a call or an email to do'),
    clientIds: Clients,
    what: z.enum(['call', 'email']),
    at: Moment.nullable().describe('null: remove what was scheduled'),
  }),
  z.object({
    type: z.literal('log_call').describe('Log a call you already made'),
    clientId: Id,
    outcome: z.enum(CALL_OUTCOMES),
    note: text(4000).optional(),
    callbackAt: Moment.optional(),
  }),
  z.object({
    type: z.literal('add_note').describe('Add an internal note'),
    clientIds: Clients,
    text: text(5000),
  }),
  z.object({
    type: z.literal('tag').describe('Add or remove tags; an unknown tag is created'),
    clientIds: Clients,
    add: z.array(text(40)).max(10),
    remove: z.array(text(40)).max(10),
  }),
  z.object({
    type: z.literal('plan_products').describe('Change what we plan to sell them'),
    clientIds: Clients,
    add: z.array(Id).max(20).describe('products.id'),
    remove: z.array(Id).max(20).describe('products.id'),
  }),
  z.object({
    type: z.literal('assign').describe('Assign clients to someone (administrator)'),
    clientIds: Clients,
    personId: Id.nullable().describe('people.id; null: nobody'),
  }),
  z.object({
    type: z.literal('save_list').describe('Keep a list of clients, to open and call'),
    name: text(60),
    clients: z
      .array(z.object({ id: Id, reason: z.string().trim().max(250) }))
      .min(1)
      .max(500),
  }),
  z.object({
    type: z.literal('write_email').describe('Write an email; it waits in the conversation'),
    clientId: Id,
    instruction: text(2000).describe('What the email must say, with every useful fact'),
  }),
  z.object({
    type: z.literal('read_websites').describe('Read their website and redo their record'),
    clientIds: Clients,
  }),
  z.object({
    type: z.literal('do_not_contact').describe('Never contact this client again'),
    clientId: Id,
    reason: text(300),
  }),
  z.object({
    type: z.literal('find_clients').describe('Prepare a search for new clients'),
    request: text(2000).describe('What kind of place, where, what matters'),
    count: z.number().int().min(1).max(100),
  }),
  z.object({
    type: z.literal('add_sale').describe('Record a sale or a proposal'),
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
    type: z
      .literal('module')
      .describe('An action from a module, one of those listed in the instructions'),
    module: z.string().min(1).max(60),
    action: z.string().min(1).max(60),
    input: z
      .record(z.string().max(60), z.union([z.string().max(20_000), z.number(), z.boolean()]))
      .describe('Its values, by name'),
  }),
  z.object({
    type: z.literal('add_product').describe('Add a product to the catalogue (administrator)'),
    name: text(200),
    description: text(2000).nullable(),
    priceMinCents: Cents.nullable(),
    priceMaxCents: Cents.nullable().describe('null: fixed price, the one in priceMinCents'),
    billing: z.enum(BILLINGS),
  }),
]);
/** What the AI writes */
export type RawAction = z.infer<typeof AssistantActionSchema>;
/** A module's action as it reads before the click: the real values, in the module's words */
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

/** Reserved for administrators, like their pages */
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
  /** What came of it, or why it did not work */
  outcome?: string;
  /** Where to see the result, in the application */
  to?: string;
}

export type TurnState = 'running' | 'done' | 'stopped' | 'failed';
export interface AssistantTurn {
  id: number;
  question: string;
  /** Addresses of the images shown with the question */
  images: string[];
  /** What it was thinking, summed up */
  thinking: string;
  answer: string;
  /** What it looked at, in a few words */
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

/** What the server sends while answering */
export type AssistantEvent =
  | { type: 'start'; turnId: number }
  | { type: 'thinking'; text: string }
  | { type: 'text'; text: string }
  | { type: 'step'; label: string }
  | { type: 'actions'; actions: ProposedAction[] }
  | { type: 'end'; turn: AssistantTurn };

/** A client cited in an answer: [[12|Péniche Amarante]] */
export const CLIENT_REF = /\[\[(\d+)\|([^\]|]+)\]\]/g;
/** While writing, a half-written client is not shown yet */
export const withoutHalfRef = (value: string): string => value.replace(/\[(?:\[[^\]]*\]?)?$/, '');
