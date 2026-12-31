/**
 * Ce que l'application sait faire, méthode par méthode. Chacune passe par les mêmes fonctions que les écrans : mêmes
 * vérifications, mêmes droits (un commercial ne voit que ses clients), même journal, mêmes événements.
 */
import { z } from 'zod';

import { quoteClientOf } from '../../shared/quote-client.js';
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOMES,
  LEAD_STATUSES,
  type CallOutcome,
  type LeadSummary,
} from '../../shared/types.js';
import { kindsLabel, leadKinds } from '../../shared/trade.js';
import { clockTime, dayKey, dayStart, STATS_TIME_ZONE } from '../../shared/zoned.js';
import { db } from '../db/index.js';
import { blockingReasons } from '../db/dnc.js';
import { addEvent, getLeadRow, leadIdentifiers, leadRecord, listLeads } from '../db/leads.js';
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
import { defineMethod, type CoreMethod } from './method.js';
import { sales } from './sales.js';
import { search } from './search.js';
import { files } from './files.js';
import { web } from './web.js';

const Id = z.number().int().positive();
/** Un moment entier passe aussi : seul son jour compte */
const Day = z
  .string()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}/, 'un jour, AAAA-MM-JJ')
  .transform((text) => text.slice(0, 10))
  .refine((day) => !Number.isNaN(Date.parse(`${day}T00:00:00Z`)), 'ce jour n’existe pas');
const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const Moment = z.string().datetime({ offset: true });
const page = (most: number, usual: number) => ({
  limit: z.number().int().min(1).max(most).default(usual),
  offset: z.number().int().min(0).default(0),
});
const slice = <T>(items: readonly T[], { limit, offset }: { limit: number; offset: number }): T[] =>
  items.slice(offset, offset + limit);

/* ---- Clients ----------------------------------------------------------------------------------------------------- */

const CLIENT =
  '{ id: number; name: string; city: string | null; website: string | null; email: string | null; phone: string | null; contactName: string | null; activity: string | null; status: string; statusLabel: string; statusColor: string; role: string; tags: string[]; assignedTo: { id: number; name: string } | null; nextActionAt: string | null; emailDueAt: string | null; lastContactAt: string | null; updatedAt: string; source: string | null }';

/** La couleur de son point, comme dans la liste des clients */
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
/** Ni déjà client, ni opposé à tout contact */
const isProspect = ({ id, role }: LeadSummary): boolean =>
  role !== 'converti' &&
  role !== 'ne_plus_contacter' &&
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
const FULL_CLIENT = `${CLIENT} & { emails: string[]; phones: string[]; notes: string | null; createdAt: string; meetings: { at: string; place: string | null; contactName: string | null; note: string | null }[]; legal: { name: string; address: string | null; email: string | null; siret: string | null } /* ce qu’on imprime de lui sur un devis */; record: object | null }`;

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
      'Les clients que la personne peut voir, ceux à rappeler d’abord. L’équipe renomme et ajoute ses étapes (`status`) ; `role` dit ce que chacune veut dire, `libre` quand elle ne change rien. `nextActionAt` : quand le rappeler, `emailDueAt` : quand lui écrire.',
    permission: 'clients:read',
    input: z.object({
      search: z.string().max(200).optional().describe('nom, ville, e-mail, téléphone…'),
      status: z.string().max(40).optional().describe('clé donnée par clients.statuses'),
      role: z.enum(LEAD_STATUSES).optional().describe('ce que veut dire son étape'),
      prospects: z
        .boolean()
        .optional()
        .describe(
          'true : seulement ceux qu’on peut encore démarcher, ni clients ni opposés à tout contact',
        ),
      tag: z.string().max(80).optional().describe('nom d’une étiquette'),
      ids: z.array(Id).max(2000).optional().describe('seulement ceux-là, s’il les voit encore'),
      ...page(2000, 500),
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
    about: 'Un client et sa fiche entière.',
    permission: 'clients:read',
    input: z.object({ id: Id }),
    returns: FULL_CLIENT,
    run: ({ id }) => fullClient(id),
  }),
  defineMethod({
    name: 'clients.history',
    about: 'Ce qui s’est dit avec lui (appels, e-mails, notes), une phrase datée par échange.',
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
    about: 'Les étapes possibles d’un client, dans l’ordre du suivi.',
    permission: 'clients:read',
    input: z.object({}),
    returns: '{ key: string; label: string; color: string }[]',
    run: () => listStatuses().map(({ key, label, color }) => ({ key, label, color })),
  }),
  defineMethod({
    name: 'clients.tags',
    about: 'Les étiquettes de l’équipe.',
    permission: 'clients:read',
    input: z.object({}),
    returns: '{ id: number; label: string }[]',
    run: () => listTags(salesScope()).map(({ id, label }) => ({ id, label })),
  }),
  defineMethod({
    name: 'clients.kinds',
    about:
      'Les types de clients de l’équipe : « Salles », « Restaurants »… Un seul : inutile de le demander.',
    permission: 'clients:read',
    input: z.object({}),
    returns: '{ key: string; label: string }[]',
    run: () => leadKinds().map(({ id }) => ({ key: id, label: kindsLabel(id) })),
  }),
  defineMethod({
    name: 'clients.create',
    about: 'Ajoute un client. Refusé s’il existe déjà ou s’il ne veut plus être contacté.',
    permission: 'clients:write',
    input: z.object({
      ...Contact,
      name: z.string().trim().min(1).max(120),
      ifKnown: z
        .enum(['refuse', 'return'])
        .default('refuse')
        .describe('return : s’il existe déjà et que la personne le voit, rend celui-là, inchangé'),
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
      if (refused) throw new AppError(`« ${refused.label} » : ${refused.reason}`, 409);
      return fullClient(report.created[0]!.id);
    },
  }),
  defineMethod({
    name: 'clients.update',
    about: 'Corrige un client. Ce qui n’est pas donné ne change pas.',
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
    about: 'Change son étape, comme depuis sa fiche.',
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
    about: 'Écrit une note dans sa conversation.',
    permission: 'clients:write',
    input: z.object({ id: Id, text: z.string().trim().min(1).max(5000) }),
    returns: '{ id: number }',
    run: ({ id, text }) => {
      assertLeadAccess(id);
      return { id: addEvent(id, 'note', text) };
    },
  }),
];

/* ---- Appels ------------------------------------------------------------------------------------------------------- */

const calls: CoreMethod[] = [
  defineMethod({
    name: 'calls.list',
    about:
      'Les appels notés, du plus récent au plus ancien. Un commercial a ceux de ses clients et ceux qu’il a passés. `day` et `time` : le jour et l’heure à Paris, comme `from` et `to`. `open` : faux quand le client est maintenant suivi par quelqu’un d’autre, sa page ne s’ouvre plus pour cette personne. `aiMayRead` : faux quand la personne a demandé que l’IA ne lise pas cette note.',
    permission: 'calls:read',
    input: z.object({
      from: Day.optional().describe('AAAA-MM-JJ compris'),
      to: Day.optional().describe('AAAA-MM-JJ compris'),
      clientId: Id.optional(),
      outcome: z.enum(CALL_OUTCOMES).optional(),
      ...page(5000, 1000),
    }),
    returns:
      '{ id: number; at: string; day: string; time: string; outcome: string; outcomeLabel: string; note: string | null; aiMayRead: boolean; clientId: number; clientName: string; city: string | null; open: boolean; userId: number | null; by: string | null }[]',
    run: ({ from, to, clientId, outcome, limit, offset }) => {
      const scope = salesScope();
      const where = ['leads.deleted_at IS NULL'];
      const params: (string | number)[] = [];
      const add = (sql: string, ...values: (string | number)[]) => {
        where.push(sql);
        params.push(...values);
      };
      if (scope !== null)
        add('(leads.assigned_user_id = ? OR call_logs.user_id = ?)', scope, scope);
      if (clientId !== undefined) add('call_logs.lead_id = ?', clientId);
      if (outcome) add('call_logs.outcome = ?', outcome);
      if (from) add('call_logs.at >= ?', dayStart(from, STATS_TIME_ZONE));
      if (to) add('call_logs.at < ?', dayStart(nextDay(to), STATS_TIME_ZONE));
      const rows = db()
        .prepare(
          `SELECT call_logs.id, call_logs.at, call_logs.outcome, call_logs.note, call_logs.include_in_ai AS aiMayRead, leads.id AS clientId,
             COALESCE(leads.name, leads.website, 'Client ' || leads.id) AS clientName, leads.city,
             leads.assigned_user_id AS owner, call_logs.user_id AS userId, users.name AS by
           FROM call_logs JOIN leads ON leads.id = call_logs.lead_id
           LEFT JOIN users ON users.id = call_logs.user_id
           WHERE ${where.join(' AND ')} ORDER BY call_logs.at DESC, call_logs.id DESC LIMIT ? OFFSET ?`,
        )
        .all(...params, limit, offset) as unknown as {
        at: string;
        outcome: CallOutcome;
        aiMayRead: number;
        owner: number | null;
      }[];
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
    about: 'Les issues possibles d’un appel.',
    permission: 'calls:read',
    input: z.object({}),
    returns: '{ key: string; label: string }[]',
    run: () => CALL_OUTCOMES.map((key) => ({ key, label: CALL_OUTCOME_LABELS[key] })),
  }),
  defineMethod({
    name: 'calls.log',
    about: 'Note un appel qui vient d’être passé ; l’étape du client suit toute seule.',
    permission: 'calls:write',
    input: z.object({
      clientId: Id,
      outcome: z.enum(CALL_OUTCOMES),
      note: z.string().max(2000).nullable().optional(),
      callbackAt: Moment.nullable().optional().describe('obligatoire quand il faut le rappeler'),
    }),
    returns: FULL_CLIENT,
    run: ({ clientId, ...call }) => {
      assertLeadAccess(clientId);
      logCall(clientId, call);
      return fullClient(clientId);
    },
  }),
];

/* ---- L'équipe ----------------------------------------------------------------------------------------------- */

const others: CoreMethod[] = [
  defineMethod({
    name: 'team.me',
    about: 'La personne connectée ; null quand le module travaille tout seul.',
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
    about: 'Les comptes actifs de l’équipe.',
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
