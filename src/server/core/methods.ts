/**
 * What the application can do, method by method. Each goes through the same functions as the screens: same checks, same
 * permissions (a salesperson only sees their clients), same log, same events.
 */
import { and, desc, eq, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { quoteClientOf } from '../../shared/quote-client.js';
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOMES,
  LEAD_STATUSES,
  type LeadSummary,
} from '../../shared/types.js';
import { kindsLabel, leadKinds } from '../../shared/trade.js';
import { clockTime, dayKey, dayStart, STATS_TIME_ZONE } from '../../shared/zoned.js';
import { coalesce } from '../db/functions.js';
import { db } from '../db/index.js';
import { blockingReasons } from '../db/dnc.js';
import { addEvent, getLeadRow, leadIdentifiers, leadRecord, listLeads } from '../db/leads.js';
import { callLogs, leads, users } from '../db/schema/index.js';
import { listStatuses, statusLabel } from '../db/statuses.js';
import { dotOf } from '../../shared/statuses.js';
import { listTags } from '../db/tags.js';
import { AppError } from '../lib/errors.js';
import { isWonByModule } from '../modules/registry.js';
import { changeLead, leadDetail, logCall } from '../routes/leads.js';
import { assertLeadAccess } from '../services/accounts/access.js';
import { currentUser, salesScope } from '../services/accounts/context.js';
import { accountOptions } from '../services/accounts/store.js';
import { importRows } from '../services/leads/import.js';
import { leadHistory } from '../services/leads/history.js';
import { ai } from './ai.js';
import { mail } from './mail.js';
import { defineMethod, MAX_LIST, type CoreMethod } from './method.js';
import { sales } from './sales.js';
import { search } from './search.js';
import { files } from './files.js';
import { web } from './web.js';

const Id = z.number().int().positive();
/** A full timestamp is accepted too: only its day counts */
const Day = z
  .string()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}/, 'a day, YYYY-MM-DD')
  .transform((text) => text.slice(0, 10))
  .refine((day) => !Number.isNaN(Date.parse(`${day}T00:00:00Z`)), 'this day doesn’t exist');
const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const Moment = z.string().datetime({ offset: true });
const page = (usual: number) => ({
  limit: z.number().int().min(1).max(MAX_LIST).default(usual),
  offset: z.number().int().min(0).default(0),
});
const slice = <T>(items: readonly T[], { limit, offset }: { limit: number; offset: number }): T[] =>
  items.slice(offset, offset + limit);

/* ---- Clients ----------------------------------------------------------------------------------------------------- */

const CLIENT =
  '{ id: number; name: string; city: string | null; website: string | null; email: string | null; phone: string | null; contactName: string | null; activity: string | null; status: string; statusLabel: string; statusColor: string; role: string; tags: string[]; assignedTo: { id: number; name: string } | null; nextActionAt: string | null; emailDueAt: string | null; lastContactAt: string | null; updatedAt: string; source: string | null }';

/** The color of its dot, as in the client list */
function statusColor(key: string): string {
  const status = listStatuses().find((other) => other.key === key);
  return status ? dotOf(status) : 'var(--muted)';
}

function clientOf(lead: LeadSummary, tags: ReadonlyMap<number, string>) {
  return {
    id: lead.id,
    name: lead.name ?? lead.website ?? `Client ${lead.id}`,
    city: lead.city,
    website: lead.website,
    email: lead.email,
    phone: lead.phone,
    contactName: lead.contactName,
    activity: lead.activity,
    status: lead.status,
    statusLabel: statusLabel(lead.status),
    statusColor: statusColor(lead.status),
    role: lead.role,
    tags: lead.tagIds.flatMap((id) => tags.get(id) ?? []),
    assignedTo:
      lead.assignedUserId && lead.assignedUserName
        ? { id: lead.assignedUserId, name: lead.assignedUserName }
        : null,
    nextActionAt: lead.nextActionAt,
    emailDueAt: lead.emailDueAt,
    lastContactAt: lead.lastContactAt,
    updatedAt: lead.updatedAt,
    source: lead.source,
  };
}
/** Neither already a client, nor opposed to any contact */
const isProspect = ({ id, role }: LeadSummary): boolean =>
  role !== 'converted' &&
  role !== 'do_not_contact' &&
  !isWonByModule(id) &&
  !blockingReasons(leadIdentifiers(getLeadRow(id))).length;
const tagNames = () => new Map(listTags().map(({ id, label }) => [id, label]));

function fullClient(id: number) {
  assertLeadAccess(id);
  const detail = leadDetail(id);
  return {
    ...clientOf(detail, tagNames()),
    emails: detail.emails,
    phones: detail.phonesToCall.map(({ label }) => label),
    notes: detail.notes,
    createdAt: detail.createdAt,
    meetings: detail.meetings.map(({ at, place, contactName, note }) => ({
      at,
      place,
      contactName,
      note,
    })),
    legal: quoteClientOf(detail),
    record: leadRecord(getLeadRow(id)),
  };
}
const FULL_CLIENT = `${CLIENT} & { emails: string[]; phones: string[]; notes: string | null; createdAt: string; meetings: { at: string; place: string | null; contactName: string | null; note: string | null }[]; legal: { name: string; address: string | null; email: string | null; siret: string | null } /* what is printed about them on a quote */; record: object | null }`;

const Contact = {
  name: z.string().max(120).nullable().optional(),
  website: z.string().max(300).nullable().optional(),
  email: z.string().max(254).nullable().optional(),
  phone: z.string().max(160).nullable().optional(),
  city: z.string().max(120).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
};

const clients: CoreMethod[] = [
  defineMethod({
    name: 'clients.list',
    about:
      'The clients the person can see, those to call back first. The team renames and adds its own stages (`status`); `role` says what each one means, `custom` when it changes nothing. `nextActionAt`: when to call them back, `emailDueAt`: when to write to them.',
    permission: 'clients:read',
    input: z.object({
      search: z.string().max(200).optional().describe('name, city, email, phone…'),
      status: z.string().max(40).optional().describe('key given by clients.statuses'),
      role: z.enum(LEAD_STATUSES).optional().describe('what their stage means'),
      prospects: z
        .boolean()
        .optional()
        .describe(
          'true: only those who can still be prospected, neither clients nor opposed to any contact',
        ),
      tag: z.string().max(80).optional().describe('name of a tag'),
      ids: z
        .array(Id)
        .max(MAX_LIST)
        .optional()
        .describe('only these ones, if the person can still see them'),
      ...page(500),
    }),
    returns: `(${CLIENT})[]`,
    run: ({ search, status, role, prospects, tag, ids, ...range }) => {
      const tags = tagNames();
      const scope = salesScope();
      const found = listLeads({ q: search, status, ...(scope !== null && { assignedTo: scope }) });
      const wanted = ids && new Set(ids);
      const all = found
        .filter(
          (lead) =>
            (!wanted || wanted.has(lead.id)) &&
            (!role || lead.role === role) &&
            (!prospects || isProspect(lead)),
        )
        .map((lead) => clientOf(lead, tags));
      return slice(tag ? all.filter((client) => client.tags.includes(tag)) : all, range);
    },
  }),
  defineMethod({
    name: 'clients.get',
    about: 'A client and their whole record.',
    permission: 'clients:read',
    input: z.object({ id: Id }),
    returns: FULL_CLIENT,
    run: ({ id }) => fullClient(id),
  }),
  defineMethod({
    name: 'clients.history',
    about: 'What was said with them (calls, emails, notes), one dated sentence per exchange.',
    permission: 'clients:read',
    input: z.object({ id: Id, limit: z.number().int().min(1).max(100).default(30) }),
    returns: 'string[]',
    run: ({ id, limit }) => {
      assertLeadAccess(id);
      return leadHistory(id, limit);
    },
  }),
  defineMethod({
    name: 'clients.statuses',
    about: 'The possible stages of a client, in follow-up order.',
    permission: 'clients:read',
    input: z.object({}),
    returns: '{ key: string; label: string; color: string }[]',
    run: () => listStatuses().map(({ key, label, color }) => ({ key, label, color })),
  }),
  defineMethod({
    name: 'clients.tags',
    about: 'The team’s tags.',
    permission: 'clients:read',
    input: z.object({}),
    returns: '{ id: number; label: string }[]',
    run: () => listTags(salesScope()).map(({ id, label }) => ({ id, label })),
  }),
  defineMethod({
    name: 'clients.kinds',
    about: 'The team’s kinds of clients: “Venues”, “Restaurants”… Only one: no need to ask for it.',
    permission: 'clients:read',
    input: z.object({}),
    returns: '{ key: string; label: string }[]',
    run: () => leadKinds().map(({ id }) => ({ key: id, label: kindsLabel(id) })),
  }),
  defineMethod({
    name: 'clients.create',
    about: 'Add a client. Refused if they already exist or no longer want to be contacted.',
    permission: 'clients:write',
    input: z.object({
      ...Contact,
      name: z.string().trim().min(1).max(120),
      ifKnown: z
        .enum(['refuse', 'return'])
        .default('refuse')
        .describe(
          'return: if they already exist and the person can see them, returns that client, unchanged',
        ),
    }),
    returns: FULL_CLIENT,
    run: ({ name, website, email, phone, city, notes, ifKnown }, { moduleId }) => {
      const report = importRows(
        [
          {
            name,
            website: website ?? null,
            email: email ?? null,
            phone: phone ?? null,
            city: city ?? null,
            notes: notes ?? null,
          },
        ],
        `module:${moduleId}`,
        false,
      );
      const known = report.duplicates[0]?.id;
      if (ifKnown === 'return' && known) return fullClient(known);
      const refused = report.blocked[0] ?? report.duplicates[0] ?? report.invalid[0];
      if (refused) throw new AppError(`“${refused.label}”: ${refused.reason}`, 409);
      return fullClient(report.created[0]!.id);
    },
  }),
  defineMethod({
    name: 'clients.update',
    about: 'Correct a client. What isn’t given doesn’t change.',
    permission: 'clients:write',
    input: z.object({ id: Id, ...Contact, nextActionAt: Moment.nullable().optional() }),
    returns: FULL_CLIENT,
    run: ({ id, ...changes }) => {
      assertLeadAccess(id);
      changeLead(id, changes);
      return fullClient(id);
    },
  }),
  defineMethod({
    name: 'clients.setStatus',
    about: 'Change their stage, as from their record.',
    permission: 'clients:write',
    input: z.object({ id: Id, status: z.string().max(40) }),
    returns: FULL_CLIENT,
    run: ({ id, status }) => {
      assertLeadAccess(id);
      changeLead(id, { status, exact: true });
      return fullClient(id);
    },
  }),
  defineMethod({
    name: 'clients.addNote',
    about: 'Write a note in their conversation.',
    permission: 'clients:write',
    input: z.object({ id: Id, text: z.string().trim().min(1).max(5000) }),
    returns: '{ id: number }',
    run: ({ id, text }) => {
      assertLeadAccess(id);
      return { id: addEvent(id, 'note', text) };
    },
  }),
];

/* ---- Calls -------------------------------------------------------------------------------------------------------- */

const calls: CoreMethod[] = [
  defineMethod({
    name: 'calls.list',
    about:
      'The calls logged, from newest to oldest. A salesperson gets those of their clients and those they made. `day` and `time`: the day and time in Paris, like `from` and `to`. `open`: false when the client is now followed by someone else, and their page no longer opens for this person. `aiMayRead`: false when the person asked that AI not read this note.',
    permission: 'calls:read',
    input: z.object({
      from: Day.optional().describe('YYYY-MM-DD included'),
      to: Day.optional().describe('YYYY-MM-DD included'),
      clientId: Id.optional(),
      outcome: z.enum(CALL_OUTCOMES).optional(),
      ...page(1000),
    }),
    returns:
      '{ id: number; at: string; day: string; time: string; outcome: string; outcomeLabel: string; note: string | null; aiMayRead: boolean; clientId: number; clientName: string; city: string | null; open: boolean; userId: number | null; by: string | null }[]',
    run: ({ from, to, clientId, outcome, limit, offset }) => {
      const scope = salesScope();
      const rows = db()
        .select({
          id: callLogs.id,
          at: callLogs.at,
          outcome: callLogs.outcome,
          note: callLogs.note,
          aiMayRead: callLogs.include_in_ai,
          clientId: leads.id,
          clientName: coalesce<string>(leads.name, leads.website, sql`'Client ' || ${leads.id}`),
          city: leads.city,
          owner: leads.assigned_user_id,
          userId: callLogs.user_id,
          by: users.name,
        })
        .from(callLogs)
        .innerJoin(leads, eq(leads.id, callLogs.lead_id))
        .leftJoin(users, eq(users.id, callLogs.user_id))
        .where(
          and(
            isNull(leads.deleted_at),
            scope === null
              ? undefined
              : or(eq(leads.assigned_user_id, scope), eq(callLogs.user_id, scope)),
            clientId === undefined ? undefined : eq(callLogs.lead_id, clientId),
            outcome && eq(callLogs.outcome, outcome),
            from ? gte(callLogs.at, dayStart(from, STATS_TIME_ZONE)) : undefined,
            to ? lt(callLogs.at, dayStart(nextDay(to), STATS_TIME_ZONE)) : undefined,
          ),
        )
        .orderBy(desc(callLogs.at), desc(callLogs.id))
        .limit(limit)
        .offset(offset)
        .all();
      return rows.map(({ owner, ...row }) => ({
        ...row,
        day: dayKey(new Date(row.at), STATS_TIME_ZONE),
        time: clockTime(new Date(row.at), STATS_TIME_ZONE),
        outcomeLabel: CALL_OUTCOME_LABELS[row.outcome] ?? row.outcome,
        aiMayRead: row.aiMayRead === 1,
        open: scope === null || owner === scope,
      }));
    },
  }),
  defineMethod({
    name: 'calls.outcomes',
    about: 'The possible outcomes of a call.',
    permission: 'calls:read',
    input: z.object({}),
    returns: '{ key: string; label: string }[]',
    run: () => CALL_OUTCOMES.map((key) => ({ key, label: CALL_OUTCOME_LABELS[key] })),
  }),
  defineMethod({
    name: 'calls.log',
    about: 'Log a call that was just made; the client’s stage follows on its own.',
    permission: 'calls:write',
    input: z.object({
      clientId: Id,
      outcome: z.enum(CALL_OUTCOMES),
      note: z.string().max(2000).nullable().optional(),
      callbackAt: Moment.nullable()
        .optional()
        .describe('required when they need to be called back'),
    }),
    returns: FULL_CLIENT,
    run: ({ clientId, ...call }) => {
      assertLeadAccess(clientId);
      logCall(clientId, call);
      return fullClient(clientId);
    },
  }),
];

/* ---- The team ----------------------------------------------------------------------------------------------- */

const others: CoreMethod[] = [
  defineMethod({
    name: 'team.me',
    about: 'The signed-in person; null when the module is working on its own.',
    permission: null,
    input: z.object({}),
    returns: '{ id: number; name: string; role: "admin" | "sales" } | null',
    run: () => {
      const user = currentUser();
      return user && { id: user.id, name: user.name, role: user.role };
    },
  }),
  defineMethod({
    name: 'team.list',
    about: 'The team’s active accounts.',
    permission: 'team:read',
    input: z.object({}),
    returns: '{ id: number; name: string; role: "admin" | "sales" }[]',
    run: () =>
      accountOptions()
        .filter(({ active }) => active)
        .map(({ id, name, role }) => ({ id, name, role })),
  }),
];

export const CORE_METHODS: readonly CoreMethod[] = [
  ...clients,
  ...calls,
  ...sales,
  ...mail,
  ...search,
  ...others,
  ...ai,
  ...web,
  ...files,
];
