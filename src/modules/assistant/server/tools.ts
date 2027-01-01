import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import {
  isModuleActive,
  moduleActions,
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
  type ModuleCard,
  type RawAction,
} from '../shared/assistant.js';

const Label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .describe(
    'What you are looking at, shown to the person while they wait, in their language: “This week’s calls”',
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
      'Reads the application’s data with an SQLite query (SELECT or WITH). Returns the columns and 300 rows at most.',
    input_schema: schemaOf(QuerySchema),
  },
  {
    name: 'read_client',
    description:
      'A client’s whole record: contact details, rooms and prices, what we want to sell them, and the latest calls, notes and emails.',
    input_schema: schemaOf(ReadClientSchema),
  },
  {
    name: 'propose_actions',
    description:
      'Shows actions that are ready to carry out. Nothing changes until the person clicks. One call per answer, with all the actions.',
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

/** Checks what the AI proposes before showing it: an impossible action goes back to it, with the reason */
export function checkActions(input: unknown, admin: boolean): AssistantAction[] {
  const parsed = ProposalSchema.safeParse(input);
  if (!parsed.success)
    throw new Error(
      parsed.error.issues
        .slice(0, 6)
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; '),
    );
  const { actions } = parsed.data;
  const productIds = new Set(listProducts().map(({ id }) => id));
  const statuses = listStatuses();
  for (const action of actions) {
    if (!admin && ADMIN_ACTIONS.includes(action.type))
      throw new Error(`${action.type} is for administrators only.`);
    for (const id of clientIdsOf(action)) {
      try {
        assertLeadsAccess([id]);
        getLeadRow(id);
      } catch (error) {
        if (error instanceof NotFoundError) throw new Error(`There is no client no. ${id}.`);
        throw error;
      }
    }
    if (action.type === 'find_clients' && !isModuleActive('find'))
      throw new Error('The Find module is off: say so, without proposing the action.');
    if (action.type === 'set_status') {
      const status = statuses.find(({ key }) => key === action.status);
      if (!status) throw new Error(`Unknown status: ${action.status}.`);
      if (status.role === 'do_not_contact')
        throw new Error('For “do not contact”, use do_not_contact.');
    }
    if (action.type === 'plan_products') {
      const unknown = [...action.add, ...action.remove].find((id) => !productIds.has(id));
      if (unknown) throw new Error(`There is no product no. ${unknown}.`);
    }
    if (action.type === 'assign' && action.personId !== null) {
      const { personId } = action;
      if (!accountOptions().some(({ id }) => id === personId))
        throw new Error(`There is no person no. ${personId} on the team.`);
    }
    if (
      action.type === 'create_clients' &&
      action.clients.some(
        ({ name, website, email, phone }) => !name && !website && !email && !phone,
      )
    )
      throw new Error('Each record needs a name, a website, an email or a phone number.');
  }
  return actions.map((action) =>
    action.type === 'module' ? { ...action, card: moduleCard(action, admin) } : action,
  );
}

type InModule = Extract<RawAction, { type: 'module' }>;
export function findModuleAction({ module, action }: InModule, admin: boolean) {
  const found = moduleActions().find((item) => item.module === module && item.action === action);
  if (!found || (found.adminOnly && !admin))
    throw new Error(`The module “${module}” has no action “${action}”.`);
  return found;
}

/** Checks the values, and returns them in the module's words: the person reads what will really be written */
export function moduleCard(proposed: InModule, admin: boolean): ModuleCard {
  const { label, to, input: fields } = findModuleAction(proposed, admin);
  const { input } = proposed;
  const extra = Object.keys(input).find((key) => !Object.hasOwn(fields, key));
  if (extra) throw new Error(`“${extra}” does not exist in this action.`);
  const values = Object.entries(fields).flatMap(([key, field]): ModuleCard['values'] => {
    const value = input[key];
    const wrong = (expected: string) => new Error(`${key}: ${expected}.`);
    if (value === undefined || value === '') {
      if (field.optional) return [];
      throw wrong(`“${field.label}” is missing`);
    }
    if (field.choices) {
      if (!Object.hasOwn(field.choices, String(value)))
        throw wrong(`one of ${Object.keys(field.choices).join(', ')}`);
      return [{ label: field.label, value: field.choices[String(value)]!, format: 'choice' }];
    }
    if (field.format === 'money' && !Number.isSafeInteger(value)) throw wrong('an amount in cents');
    if (field.format === 'date' && !z.iso.date().safeParse(value).success)
      throw wrong('a day as YYYY-MM-DD');
    if (field.format === 'client') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
        throw wrong('a client’s number');
      assertLeadsAccess([value]);
      getLeadRow(value);
    }
    return [{ label: field.label, value, format: field.format }];
  });
  return { label, values, to };
}
