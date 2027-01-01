/** Access to leads, their collected pages, their call log and their texts. */
import {
  and,
  asc,
  count,
  desc,
  eq,
  getColumns,
  inArray,
  isNotNull,
  isNull,
  max,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/sqlite-core';

import { createSearch } from '../../shared/search.js';
import type { CompanyInfo } from '../../shared/company.js';
import type { EmailOpens, SentEmails } from '../../shared/email-tracking.js';
import { followUpState, type FollowUpDelays } from '../../shared/follow-up.js';
import type { EmailContext, Journey, SequenceStatus } from '../../shared/outbox.js';
import {
  EMAIL_VARIANTS,
  TEXT_KIND_LABELS,
  type CallLogEntry,
  type CallOutcome,
  type CollectionSummary,
  type EmailKind,
  type EmailVariant,
  type FollowUpState,
  type GeneratedText,
  type LeadEvent,
  type LeadEventKind,
  type LeadRecord,
  type LeadStatus,
  type LeadSummary,
  type Meeting,
  type SiretCheck,
  type TextKind,
  type TextLanguage,
  type TextVariant,
} from '../../shared/types.js';
import { phoneList } from '../../shared/phones.js';
import type { SalesPlan } from '../../shared/sales.js';
import { NotFoundError } from '../lib/errors.js';
import { emitModuleEvent } from '../modules/queue.js';
import { isWonByModule, leadScore, moduleFacts } from '../modules/registry.js';
import { identifiersOf, type Identifiers, type KnownLead } from '../lib/matching.js';
import {
  allEmails,
  parseEmails,
  type EmailSources,
  changeEmails,
  type EmailChange,
} from '../lib/emails.js';
import { parseWebsites } from '../lib/websites.js';
import { addDnc } from './dnc.js';
import { normalizeEmail, normalizePhone, siteKey } from '../../shared/normalize.js';
import { currentSettings } from '../services/settings/index.js';
import { currentUserId } from '../services/accounts/context.js';
import {
  coalesce,
  excluded,
  jsonArrayOf,
  jsonObject,
  jsonObjectOf,
  jsonValue,
} from './functions.js';
import { db, nowIso, transaction, type Database } from './index.js';
import {
  callLogs,
  emailSequences,
  leadEvents,
  leads,
  leadTagLinks,
  liveLeads,
  meetings,
  pages,
  sentEmails,
  texts,
  textVariants,
  users,
} from './schema/index.js';
import { addStatus, isEngaged, keptBeside, statusesOf } from '../../shared/statuses.js';
import { defaultStatus, isStatusKey, roleOf, statusFor, type StatusKey } from './statuses.js';

type LeadColumns = typeof leads.$inferSelect;

export interface LeadRow extends LeadColumns {
  /** Columns computed by selectLeads (missing from a plain read of the table) */
  last_call_at?: string | null;
  /** Start of the latest note, from a call or from the conversation */
  last_note?: string | null;
  /** Last reply received, or last message sent from a mail app */
  last_message_at?: string | null;
  /** Dates emails were sent, as JSON { kind: sentAt } */
  sent_json?: string | null;
  /** State of the latest automatic sequence */
  auto_sequence_status?: SequenceStatus | null;
  /** Name of the assigned account */
  assigned_user_name?: string | null;
  /** Lead tags, JSON array of identifiers */
  tag_ids_json?: string | null;
  /** Planned appointments, JSON array */
  meetings_json?: string | null;
  /** Emails sent from Décroche whose opens are tracked, JSON */
  sent_emails_json?: string | null;
}

/** sent_emails row as the interface reads it (EmailOpens) */
const OPENS_JSON = jsonObject({
  sentAt: sentEmails.sent_at,
  openedAt: sentEmails.opened_at,
  lastOpenedAt: sentEmails.last_opened_at,
  opens: sentEmails.opens,
  maybeOpenedAt: sentEmails.maybe_opened_at,
});

/** Every note of a lead, from a call or from the conversation */
const leadNotes = () =>
  unionAll(
    db()
      .select({ at: callLogs.at, note: callLogs.note })
      .from(callLogs)
      .where(and(eq(callLogs.lead_id, liveLeads.id), ne(callLogs.note, ''))),
    db()
      .select({ at: leadEvents.at, note: leadEvents.detail })
      .from(leadEvents)
      .where(
        and(
          eq(leadEvents.lead_id, liveLeads.id),
          inArray(leadEvents.kind, ['note', 'meeting_held']),
          ne(leadEvents.detail, ''),
        ),
      ),
  ).as('notes');

/** Leads with what their calls, messages, emails and meetings say, in a single query */
function selectLeads() {
  const notes = leadNotes();
  const planned = db()
    .select()
    .from(meetings)
    .where(and(eq(meetings.lead_id, liveLeads.id), eq(meetings.status, 'planned')))
    .orderBy(meetings.at, meetings.id)
    .as('planned');
  return db()
    .select({
      ...getColumns(liveLeads),
      last_call_at: db()
        .select({ at: max(callLogs.at).as('at') })
        .from(callLogs)
        .where(eq(callLogs.lead_id, liveLeads.id))
        .as('last_call_at'),
      last_note: db()
        .select({ note: sql<string>`substr(${notes.note}, 1, 180)`.as('note') })
        .from(notes)
        .orderBy(desc(notes.at))
        .limit(1)
        .as('last_note'),
      last_message_at: db()
        .select({ at: max(leadEvents.at).as('at') })
        .from(leadEvents)
        .where(
          and(
            eq(leadEvents.lead_id, liveLeads.id),
            inArray(leadEvents.kind, ['email_reply', 'message_sent', 'meeting_held']),
          ),
        )
        .as('last_message_at'),
      sent_json: db()
        .select({ sent: jsonObjectOf(texts.kind, texts.sent_at).as('sent') })
        .from(texts)
        .where(and(eq(texts.lead_id, liveLeads.id), isNotNull(texts.sent_at)))
        .as('sent_json'),
      auto_sequence_status: db()
        .select({ status: emailSequences.status })
        .from(emailSequences)
        .where(eq(emailSequences.lead_id, liveLeads.id))
        .orderBy(desc(emailSequences.id))
        .limit(1)
        .as('auto_sequence_status'),
      assigned_user_name: db()
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, liveLeads.assigned_user_id))
        .as('assigned_user_name'),
      tag_ids_json: db()
        .select({ ids: jsonArrayOf(leadTagLinks.tag_id).as('ids') })
        .from(leadTagLinks)
        .where(eq(leadTagLinks.lead_id, liveLeads.id))
        .as('tag_ids_json'),
      meetings_json: db()
        .select({
          list: jsonArrayOf(
            jsonObject({
              id: planned.id,
              at: planned.at,
              place: planned.place,
              contactName: planned.contact_name,
              note: planned.note,
            }),
          ).as('list'),
        })
        .from(planned)
        .as('meetings_json'),
      sent_emails_json: db()
        .select({
          emails: jsonObject({
            sent: sql`count(*) OVER ()`,
            opened: sql`sum(${sentEmails.opened_at} IS NOT NULL) OVER ()`,
            maybe: sql`sum(${sentEmails.opened_at} IS NULL AND ${sentEmails.maybe_opened_at} IS NOT NULL) OVER ()`,
            last: OPENS_JSON,
          }).as('emails'),
        })
        .from(sentEmails)
        .where(
          and(
            eq(sentEmails.lead_id, liveLeads.id),
            isNotNull(sentEmails.sent_at),
            eq(sentEmails.tracked, 1),
          ),
        )
        .orderBy(desc(sentEmails.sent_at))
        .limit(1)
        .as('sent_emails_json'),
    })
    .from(liveLeads);
}

export { NotFoundError };

const parseJson = <T>(value: string | null): T | null => (value ? (JSON.parse(value) as T) : null);

const prepareLead = () =>
  selectLeads()
    .where(eq(liveLeads.id, sql.placeholder('id')))
    .prepare();
/** Exports read clients one by one, and building this query takes longer than running it: kept per connection */
const preparedLead = new WeakMap<Database, ReturnType<typeof prepareLead>>();

export function getLeadRow(id: number): LeadRow {
  const query = preparedLead.get(db()) ?? prepareLead();
  preparedLead.set(db(), query);
  const row = query.get({ id });
  if (!row) throw new NotFoundError();
  return row;
}

/** Even if deleted: a “stop” or a bounced email still counts */
function anyLeadRow(id: number): LeadRow {
  const row = db().select().from(leads).where(eq(leads.id, id)).get();
  if (!row) throw new NotFoundError();
  return row;
}

export const isLiveLead = (id: number): boolean =>
  !!db().select({ id: liveLeads.id }).from(liveLeads).where(eq(liveLeads.id, id)).get();

export const parseRecord = (json: string | null): LeadRecord | null => parseJson<LeadRecord>(json);

export function leadRecord(row: LeadRow): LeadRecord | null {
  return parseRecord(row.record_json);
}
export const emailSources = (row: LeadRow): EmailSources => ({
  main: row.email,
  record: leadRecord(row)?.emails ?? [],
  others: parseEmails(row.other_emails),
});
/** All their addresses; the first one is the one we write to */
export const leadEmails = (row: LeadRow): string[] => allEmails(emailSources(row));
/** Adds or removes an address, or picks the main one; those read on their website stay in their record */
export function changeLeadEmails(row: LeadRow, change: EmailChange): void {
  const record = leadRecord(row);
  const next = changeEmails(emailSources(row), change);
  updateLead(row.id, {
    email: next.main,
    other_emails: JSON.stringify(next.others),
    ...(record && next.record.length !== record.emails.length
      ? { record_json: JSON.stringify({ ...record, emails: next.record }) }
      : {}),
  });
}
export function leadCollection(row: LeadRow): CollectionSummary | null {
  return parseJson<CollectionSummary>(row.collection_json);
}
export function leadSiretCheck(row: LeadRow): SiretCheck | null {
  return parseJson<SiretCheck>(row.siret_check_json);
}
export function leadCompany(row: LeadRow): CompanyInfo | null {
  return parseJson<CompanyInfo>(row.company_json);
}

/** A lead's follow-up sequence; delays read from settings if not provided */
export function leadFollowUp(
  row: LeadRow,
  delays: FollowUpDelays = currentSettings(),
): FollowUpState {
  return followUpState({
    sentAt: parseJson<Partial<Record<EmailKind, string>>>(row.sent_json ?? null) ?? {},
    stoppedAt: row.follow_up_stopped_at,
    outcome: row.follow_up_outcome,
    delays,
  });
}

/** Closed behaviors: no more manual follow-up */
const CLOSED_ROLES: LeadStatus[] = ['converted', 'not_interested', 'do_not_contact'];

/** Automatic sequence that counts (a sequence canceled before approval does not count) */
function autoSequenceStatus(row: LeadRow): SequenceStatus | null {
  const status = row.auto_sequence_status ?? null;
  return status === 'canceled' ? null : status;
}

/** Photo that represents the venue in lists */
export const firstPhoto = (record: LeadRecord | null): string | null =>
  record?.studioPhotoUrls[0] ??
  record?.rooms.find((room) => room.photoUrls.length)?.photoUrls[0] ??
  null;

/** Last exchange with them, in either direction */
const lastContact = (row: LeadRow, sequence: FollowUpState): string | null =>
  [row.last_call_at, row.last_message_at, ...sequence.steps.map((step) => step.sentAt)]
    .filter((date) => !!date)
    .sort()
    .at(-1) ?? null;

export const alsoStatuses = (row: Pick<LeadRow, 'also_statuses'>): string[] =>
  (parseJson<string[]>(row.also_statuses) ?? []).filter((key) => isStatusKey(key));

/** All their statuses, the main one first */
export const allStatuses = (row: Pick<LeadRow, 'status' | 'also_statuses'>): string[] =>
  statusesOf({ status: row.status, alsoStatuses: alsoStatuses(row) });

export function toSummary(row: LeadRow, delays?: FollowUpDelays): LeadSummary {
  const record = leadRecord(row);
  const sequence = leadFollowUp(row, delays);
  const autoSequence = autoSequenceStatus(row);
  return {
    id: row.id,
    name: row.name ?? record?.name ?? null,
    website: row.website,
    otherWebsites: parseWebsites(row.other_websites),
    email: row.email ?? record?.emails[0] ?? leadEmails(row)[0] ?? null,
    phone: row.phone ?? record?.phones[0] ?? null,
    city: row.city ?? record?.city ?? null,
    status: row.status,
    role: roleOf(row.status),
    alsoStatuses: alsoStatuses(row),
    tagIds: parseJson<number[]>(row.tag_ids_json ?? null) ?? [],
    salesPlan: parseJson<SalesPlan>(row.sales_plan ?? null),
    nextActionAt: row.next_action_at,
    emailDueAt: row.email_due_at,
    linkSentAt: row.link_sent_at,
    meetings: parseJson<Meeting[]>(row.meetings_json ?? null) ?? [],
    contactNames: parseJson<Record<string, string>>(row.contact_names) ?? {},
    jobState: row.job_state,
    jobStep: row.job_step,
    jobError: row.job_error,
    updatedAt: row.updated_at,
    activity: record?.activity ?? null,
    photo: firstPhoto(record),
    contactName: record?.contactName ?? null,
    capacity: Math.max(0, ...(record?.rooms ?? []).map((room) => room.capacity ?? 0)) || null,
    source: row.source,
    lastCallAt: row.last_call_at ?? null,
    lastNote: row.last_note ?? null,
    lastContactAt: lastContact(row, sequence),
    fitScore: leadScore(row.id),
    // A sequence sent by the tool is never “to follow up” by hand
    followUp:
      (CLOSED_ROLES as readonly string[]).includes(roleOf(row.status)) || autoSequence
        ? null
        : sequence.next,
    followUpStage: sequence.stage,
    journey: row.journey ?? 'call_first',
    autoSequence,
    awaitingSince: row.awaiting_since,
    sentEmails: parseJson<SentEmails>(row.sent_emails_json ?? null),
    replyAt: row.reply_at ?? null,
    replyExcerpt: row.reply_excerpt ?? null,
    assignedUserId: row.assigned_user_id ?? null,
    assignedUserName: row.assigned_user_name ?? null,
    facts: moduleFacts(row.id),
  };
}

/**
 * All of a lead's identifiers: those from the import and those from the record. Without their other websites: “do not
 * contact” would block the competitor's domain, and so all its clients.
 */
export function leadIdentifiers(row: LeadRow): Identifiers {
  const record = leadRecord(row);
  const country = record?.country ?? null;
  return identifiersOf({
    websites: [row.website, record?.website],
    emails: leadEmails(row),
    phones: [row.phone, ...(record?.phones ?? [])],
    sirets: [record?.siret],
    country,
  });
}

export interface LeadFilter {
  /** Key of a status */
  status?: string;
  q?: string;
  /**
   * Leads of an account (“Assigned to”) or without one ('none'). For a salesperson, the route always forces their own
   * account.
   */
  assignedTo?: number | 'none';
}

/** “Assigned to” condition */
function assignedClause(assignedTo: LeadFilter['assignedTo']) {
  if (assignedTo === undefined) return undefined;
  return assignedTo === 'none'
    ? isNull(liveLeads.assigned_user_id)
    : eq(liveLeads.assigned_user_id, assignedTo);
}

export function listLeads(filter: LeadFilter): LeadSummary[] {
  const rows = selectLeads()
    .where(
      and(
        assignedClause(filter.assignedTo),
        filter.status ? eq(liveLeads.status, filter.status as StatusKey) : undefined,
      ),
    )
    .orderBy(asc(coalesce(liveLeads.next_action_at, '9999')), desc(liveLeads.updated_at))
    .limit(2000)
    .all();
  const delays = currentSettings();
  const found = filter.q ? searchRows(rows, filter.q) : rows;
  return found.map((row) => toSummary(row, delays));
}

/** Leads found, closest first, then those whose record or products quote the exact text */
function searchRows(rows: LeadRow[], query: string): LeadRow[] {
  const found = createSearch(rows, (row) => {
    const record = leadRecord(row);
    const others = parseJson<string[]>(row.other_websites ?? null) ?? [];
    return {
      name: row.name ?? record?.name ?? null,
      city: row.city ?? record?.city,
      details: [
        row.website,
        ...others,
        ...leadEmails(row),
        record?.legalName,
        record?.contactName,
        ...Object.values(parseJson<Record<string, string>>(row.contact_names) ?? {}),
        record?.instagram,
        record?.address,
      ],
      phones: [row.phone, ...(record?.phones ?? [])],
    };
  })(query);
  const text = query.trim().toLowerCase();
  const cited = rows.filter((row) =>
    [row.record_json, row.sales_plan].some((json) => json?.toLowerCase().includes(text)),
  );
  return [...new Set([...found, ...cited])];
}

export function knownLeads(): KnownLead[] {
  return db()
    .select({
      id: liveLeads.id,
      siteKey: liveLeads.site_key,
      email: liveLeads.email,
      otherEmails: liveLeads.other_emails,
      phoneKey: liveLeads.phone_key,
    })
    .from(liveLeads)
    .all()
    .map((row) => ({ ...row, otherEmails: parseEmails(row.otherEmails) }));
}

/** Address → client, with all those of each record; on a tie, the one we write to at that address */
export function leadsByEmail(): Map<string, number> {
  const rows = db()
    .select({
      id: liveLeads.id,
      email: liveLeads.email,
      other_emails: liveLeads.other_emails,
      record_emails: jsonValue<string | null>(liveLeads.record_json, '$.emails'),
    })
    .from(liveLeads)
    .orderBy(liveLeads.id)
    .all();
  const found = new Map<string, number>();
  const keep = (id: number, emails: string[]) => {
    for (const email of emails) if (!found.has(email)) found.set(email, id);
  };
  for (const { id, email } of rows) keep(id, allEmails({ main: email, record: [], others: [] }));
  for (const row of rows)
    keep(
      row.id,
      allEmails({
        main: null,
        record: parseEmails(row.record_emails),
        others: parseEmails(row.other_emails),
      }),
    );
  return found;
}

/** Name, city and website of each lead: recognize an already known business in a search */
export function knownLeadPlaces(): {
  id: number;
  name: string | null;
  city: string | null;
  siteKey: string | null;
}[] {
  return db()
    .select({
      id: liveLeads.id,
      name: liveLeads.name,
      city: liveLeads.city,
      siteKey: liveLeads.site_key,
    })
    .from(liveLeads)
    .all();
}

export function insertLead(input: {
  name: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  notes: string | null;
  source: string;
  /** Journey, “call first” by default */
  journey?: Journey;
  /** By default, the account that imports, keeps a search candidate or creates the lead */
  assignedUserId?: number | null;
}): number {
  const now = nowIso();
  const { id } = db()
    .insert(leads)
    .values({
      name: input.name,
      website: input.website,
      site_key: siteKey(input.website),
      email: normalizeEmail(input.email),
      phone: input.phone,
      phone_key: normalizePhone(input.phone),
      city: input.city,
      notes: input.notes,
      source: input.source,
      // Status of new leads chosen by the admin
      status: defaultStatus(),
      journey: input.journey ?? 'call_first',
      assigned_user_id: input.assignedUserId === undefined ? currentUserId() : input.assignedUserId,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: leads.id })
    .get();
  emitModuleEvent('lead.created', id, { source: input.source });
  return id;
}

type Updatable = Partial<
  Omit<
    LeadColumns,
    | 'id'
    | 'site_key'
    | 'phone_key'
    | 'source'
    | 'created_at'
    | 'updated_at'
    | 'deleted_at'
    | 'deleted_by'
  >
>;

/** The first number: without a record, a second one may follow in the same field */
const phoneKey = (phone: string | null) => normalizePhone(phoneList([phone ?? ''])[0]);

/**
 * Recomputes the missing website and number keys: changing stage or date erased them, and the import no longer
 * recognized these clients. At startup, without touching anything else.
 */
export function restoreKeys(): number {
  const rows = db()
    .select({ id: liveLeads.id, website: liveLeads.website, phone: liveLeads.phone })
    .from(liveLeads)
    .where(
      or(
        and(isNotNull(liveLeads.website), isNull(liveLeads.site_key)),
        and(isNotNull(liveLeads.phone), isNull(liveLeads.phone_key)),
      ),
    )
    .all();
  return transaction(() => {
    let restored = 0;
    for (const row of rows) {
      const [site, phone] = [siteKey(row.website), phoneKey(row.phone)];
      if (!site && !phone) continue;
      db()
        .update(leads)
        .set({
          site_key: coalesce(leads.site_key, site),
          phone_key: coalesce(leads.phone_key, phone),
        })
        .where(eq(leads.id, row.id))
        .run();
      restored += 1;
    }
    return restored;
  });
}

/** The fields that hold these statuses, the main one first */
export const statusFields = ([status, ...also]: string[]): Updatable => ({
  status: status as StatusKey,
  also_statuses: JSON.stringify(also),
});

/** They received an email: their opinion does not change, it is shown alongside */
export function markEmailed(row: LeadRow): void {
  updateLead(row.id, {
    also_statuses: JSON.stringify(
      addStatus(allStatuses(row), statusFor('emailed'), roleOf).slice(1),
    ),
  });
}

/** Writing to someone starts the wait for their reply; a reply or a refusal stops it. `undefined`: nothing changes */
function awaitingAfter(row: LeadRow, fields: Updatable): string | null | undefined {
  const { status, also_statuses, link_sent_at } = fields;
  if (
    status &&
    status !== row.status &&
    (CLOSED_ROLES as readonly string[]).includes(roleOf(status))
  )
    return null;
  if (fields.reply_at) return null;
  if (link_sent_at) return link_sent_at;
  // Unchecking the box also removes the wait it had started
  if (link_sent_at === null && row.awaiting_since === row.link_sent_at) return null;
  if (status === undefined && also_statuses === undefined) return undefined;
  const emailed = (keys: string[]) => keys.some((key) => roleOf(key) === 'emailed');
  const [was, is] = [
    emailed(allStatuses(row)),
    emailed(allStatuses({ ...row, ...stripped(fields) })),
  ];
  if (was === is) return undefined;
  return is ? (row.awaiting_since ?? nowIso()) : null;
}
const stripped = ({ status, also_statuses }: Updatable) => ({
  ...(status !== undefined && { status }),
  ...(also_statuses !== undefined && { also_statuses }),
});

export function updateLead(id: number, fields: Updatable): void {
  // A logged call or a moved card changes the main one: what remains true alongside is kept
  if (fields.status !== undefined && fields.also_statuses === undefined)
    fields = {
      ...fields,
      also_statuses: JSON.stringify(keptBeside(allStatuses(anyLeadRow(id)), fields.status, roleOf)),
    };
  // Another status chosen afterwards: there is nothing left to restore
  if (fields.status !== undefined && fields.converted_from === undefined)
    fields = { ...fields, converted_from: null };
  if (fields.awaiting_since === undefined)
    fields = { ...fields, awaiting_since: awaitingAfter(anyLeadRow(id), fields) };
  const { website, email, phone } = fields;
  db()
    .update(leads)
    .set({
      ...fields,
      email: email === undefined ? undefined : normalizeEmail(email),
      // A missing field does not erase the key used to recognize this client
      site_key: website === undefined ? undefined : siteKey(website),
      phone_key: phone === undefined ? undefined : phoneKey(phone),
      updated_at: nowIso(),
    })
    .where(eq(leads.id, id))
    .run();
  if (fields.status !== undefined)
    emitModuleEvent('lead.status_changed', id, { status: fields.status });
  if (fields.record_json !== undefined) emitModuleEvent('lead.updated', id, {});
}

/* ---- Deletion: recoverable, then permanent (services/leads/trash.ts) ------------------------------------------------ */

export interface TrashedRow {
  id: number;
  name: string | null;
  city: string | null;
  website: string | null;
  deleted_at: string;
  deleted_by_name: string | null;
}

/** Deleted clients, most recent first. `scope`: only those of one salesperson. */
export function trashedLeads(scope: number | null): TrashedRow[] {
  return db()
    .select({
      id: leads.id,
      name: coalesce<string | null>(leads.name, leads.website, leads.email, leads.phone),
      city: leads.city,
      website: leads.website,
      deleted_at: leads.deleted_at,
      deleted_by_name: users.name,
    })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.deleted_by))
    .where(
      and(
        isNotNull(leads.deleted_at),
        scope === null ? undefined : eq(leads.assigned_user_id, scope),
      ),
    )
    .orderBy(desc(leads.deleted_at), desc(leads.id))
    .all() as TrashedRow[];
}

export function trashLead(id: number, userId: number | null): void {
  db()
    .update(leads)
    .set({ deleted_at: nowIso(), deleted_by: userId })
    .where(eq(leads.id, id))
    .run();
  emitModuleEvent('lead.trashed', id, {});
}

export function restoreLead(id: number): void {
  db()
    .update(leads)
    .set({
      deleted_at: null,
      deleted_by: null,
      // A site reading cut off by the deletion does not resume on its own
      job_state: sql`CASE WHEN ${inArray(leads.job_state, ['queued', 'running'])} THEN 'idle' ELSE ${leads.job_state} END`,
      job_step: null,
    })
    .where(eq(leads.id, id))
    .run();
  emitModuleEvent('lead.restored', id, {});
}

/** No way back, and only if already deleted */
export function eraseLead(id: number): void {
  const { changes } = db()
    .delete(leads)
    .where(and(eq(leads.id, id), isNotNull(leads.deleted_at)))
    .run();
  if (changes) emitModuleEvent('lead.deleted', id, {});
}

export function replacePages(
  leadId: number,
  read: { url: string; title: string | null; text: string }[],
): void {
  db().delete(pages).where(eq(pages.lead_id, leadId)).run();
  const now = nowIso();
  for (const { url, title, text } of read)
    db().insert(pages).values({ lead_id: leadId, url, title, text, fetched_at: now }).run();
}

export function getPages(leadId: number): { url: string; title: string | null; text: string }[] {
  return db()
    .select({ url: pages.url, title: pages.title, text: pages.text })
    .from(pages)
    .where(eq(pages.lead_id, leadId))
    .orderBy(pages.id)
    .all();
}

/** Logged call by the current account; returns its identifier (refusal reason attached) */
export function addCall(
  leadId: number,
  outcome: CallOutcome,
  note: string | null,
  includeInAi = true,
): number {
  emitModuleEvent('call.logged', leadId, { outcome });
  return db()
    .insert(callLogs)
    .values({
      lead_id: leadId,
      at: nowIso(),
      outcome,
      note,
      user_id: currentUserId(),
      include_in_ai: includeInAi ? 1 : 0,
    })
    .returning({ id: callLogs.id })
    .get().id;
}

export function getCalls(leadId: number): CallLogEntry[] {
  return db()
    .select({
      id: callLogs.id,
      at: callLogs.at,
      outcome: callLogs.outcome,
      note: callLogs.note,
      userName: users.name,
    })
    .from(callLogs)
    .leftJoin(users, eq(users.id, callLogs.user_id))
    .where(eq(callLogs.lead_id, leadId))
    .orderBy(desc(callLogs.at))
    .all();
}

/**
 * Adds an event to the lead's log, with the acting account; without an account (automatic sending, mailbox polling),
 * the event is the tool's. Returns its identifier.
 */
export function addEvent(
  leadId: number,
  kind: LeadEventKind,
  detail: string | null = null,
  at = nowIso(),
  includeInAi = true,
  recipients: string | null = null,
): number {
  return db()
    .insert(leadEvents)
    .values({
      lead_id: leadId,
      at,
      kind,
      detail,
      user_id: currentUserId(),
      include_in_ai: includeInAi ? 1 : 0,
      recipients: recipients || null,
    })
    .returning({ id: leadEvents.id })
    .get().id;
}

/** Removes a note written in the conversation; other events stay */
export function deleteNote(leadId: number, eventId: number): void {
  const result = db()
    .delete(leadEvents)
    .where(
      and(eq(leadEvents.id, eventId), eq(leadEvents.lead_id, leadId), eq(leadEvents.kind, 'note')),
    )
    .run();
  if (result.changes === 0) throw new NotFoundError('Note not found');
}

/** Removes the latest event of this kind: the action that wrote it is undone */
export function removeLastEvent(leadId: number, kind: LeadEventKind): void {
  const last = db()
    .select({ id: leadEvents.id })
    .from(leadEvents)
    .where(and(eq(leadEvents.lead_id, leadId), eq(leadEvents.kind, kind)))
    .orderBy(desc(leadEvents.at), desc(leadEvents.id))
    .limit(1);
  db().delete(leadEvents).where(eq(leadEvents.id, last)).run();
}

export function getEvents(leadId: number): LeadEvent[] {
  const rows = db()
    .select({
      id: leadEvents.id,
      at: leadEvents.at,
      kind: leadEvents.kind,
      detail: leadEvents.detail,
      recipients: leadEvents.recipients,
      included: leadEvents.include_in_ai,
      userName: users.name,
      opensJson: db()
        .select({ opens: OPENS_JSON.as('opens') })
        .from(sentEmails)
        .where(and(eq(sentEmails.event_id, leadEvents.id), eq(sentEmails.tracked, 1)))
        .as('opens_json'),
    })
    .from(leadEvents)
    .leftJoin(users, eq(users.id, leadEvents.user_id))
    .where(eq(leadEvents.lead_id, leadId))
    .orderBy(desc(leadEvents.at), desc(leadEvents.id))
    .all();
  return rows.map(({ included, opensJson, ...event }) => ({
    ...event,
    includeInAi: included === 1,
    opens: parseJson<EmailOpens>(opensJson),
  }));
}

export function getTexts(leadId: number): GeneratedText[] {
  const rows = db()
    .select({
      kind: texts.kind,
      subject: texts.subject,
      body: texts.body,
      language: texts.language,
      generatedAt: texts.generated_at,
      edited: texts.edited,
      sentAt: texts.sent_at,
      variant: texts.variant,
      context: texts.context,
    })
    .from(texts)
    .where(eq(texts.lead_id, leadId))
    .all();
  return rows.map((row) => ({ ...row, edited: row.edited === 1 }));
}

export function saveGeneratedText(
  leadId: number,
  kind: TextKind,
  text: { subject: string | null; body: string; language: TextLanguage },
): void {
  db()
    .insert(texts)
    .values({
      lead_id: leadId,
      kind,
      subject: text.subject,
      body: text.body,
      language: text.language,
      generated_at: nowIso(),
    })
    .onConflictDoUpdate({
      target: [texts.lead_id, texts.kind],
      set: {
        subject: excluded(texts.subject),
        body: excluded(texts.body),
        language: excluded(texts.language),
        generated_at: excluded(texts.generated_at),
        edited: 0,
      },
    })
    .run();
}

/** Replaces the three proposals of an email */
export function saveVariants(
  leadId: number,
  kind: EmailKind,
  language: TextLanguage,
  variants: Record<EmailVariant, { subject: string; body: string }>,
  context: EmailContext,
): void {
  transaction(() => {
    const now = nowIso();
    for (const variant of EMAIL_VARIANTS) {
      const { subject, body } = variants[variant];
      db()
        .insert(textVariants)
        .values({
          lead_id: leadId,
          kind,
          variant,
          subject,
          body,
          language,
          generated_at: now,
          context,
        })
        .onConflictDoUpdate({
          target: [textVariants.lead_id, textVariants.kind, textVariants.variant],
          set: {
            subject: excluded(textVariants.subject),
            body: excluded(textVariants.body),
            language: excluded(textVariants.language),
            generated_at: excluded(textVariants.generated_at),
            context: excluded(textVariants.context),
          },
        })
        .run();
    }
  });
}

export function getVariants(leadId: number): TextVariant[] {
  return db()
    .select({
      kind: textVariants.kind,
      variant: textVariants.variant,
      subject: textVariants.subject,
      body: textVariants.body,
      language: textVariants.language,
      generatedAt: textVariants.generated_at,
      context: textVariants.context,
    })
    .from(textVariants)
    .where(eq(textVariants.lead_id, leadId))
    .all();
}

/** The chosen proposal becomes the email to send (its send date, if any, is kept) */
export function chooseVariant(leadId: number, kind: EmailKind, variant: EmailVariant): void {
  const chosen = getVariants(leadId).find((item) => item.kind === kind && item.variant === variant);
  if (!chosen) throw new NotFoundError('Suggestion not found: write the suggestions first');
  db()
    .insert(texts)
    .values({
      lead_id: leadId,
      kind,
      subject: chosen.subject,
      body: chosen.body,
      language: chosen.language,
      generated_at: chosen.generatedAt,
      variant,
      context: chosen.context,
    })
    .onConflictDoUpdate({
      target: [texts.lead_id, texts.kind],
      set: {
        subject: excluded(texts.subject),
        body: excluded(texts.body),
        language: excluded(texts.language),
        generated_at: excluded(texts.generated_at),
        edited: 0,
        variant: excluded(texts.variant),
        context: excluded(texts.context),
      },
    })
    .run();
}

export function editText(
  leadId: number,
  kind: TextKind,
  text: { subject: string | null; body: string },
  /** The lead's situation: saving counts as proofreading; null for the call script */
  context: EmailContext | null,
  language: TextLanguage,
): void {
  const { subject, body } = text;
  const unchanged = sql`${texts.subject} IS ${subject} AND ${texts.body} = ${body}`;
  const result = db()
    .update(texts)
    .set({
      edited_by_user_id: sql`CASE WHEN ${unchanged} THEN ${texts.edited_by_user_id} ELSE ${currentUserId()} END`,
      edited: sql`CASE WHEN ${unchanged} THEN ${texts.edited} ELSE 1 END`,
      subject,
      body,
      context,
    })
    .where(and(eq(texts.lead_id, leadId), eq(texts.kind, kind)))
    .run();
  if (result.changes > 0) return;
  // Nothing drafted: the text is written by hand
  db()
    .insert(texts)
    .values({
      lead_id: leadId,
      kind,
      subject,
      body,
      language,
      generated_at: nowIso(),
      edited: 1,
      edited_by_user_id: currentUserId(),
      context,
    })
    .run();
}

export function markTextSent(leadId: number, kind: TextKind): void {
  const result = db()
    .update(texts)
    .set({ sent_at: nowIso() })
    .where(and(eq(texts.lead_id, leadId), eq(texts.kind, kind)))
    .run();
  if (result.changes === 0) throw new NotFoundError('Text not found');
}

/** Number of leads per status; `assignedTo`: only those of one account (salesperson) */
export function statusCounts(assignedTo?: number): Record<string, number> {
  const rows = db()
    .select({ status: liveLeads.status, n: count() })
    .from(liveLeads)
    .where(assignedClause(assignedTo))
    .groupBy(liveLeads.status)
    .all();
  return Object.fromEntries(rows.map((row) => [row.status, row.n]));
}

/** Assigns leads to an account, or removes them (null); an event in each one's log */
export function assignLeads(
  ids: readonly number[],
  user: { id: number; name: string } | null,
): number[] {
  const changed: number[] = [];
  transaction(() => {
    for (const id of new Set(ids)) {
      const row = getLeadRow(id);
      if ((row.assigned_user_id ?? null) === (user?.id ?? null)) continue;
      updateLead(id, { assigned_user_id: user?.id ?? null });
      addEvent(id, 'assigned', user ? `To ${user.name}` : 'No longer assigned to anyone');
      changed.push(id);
    }
  });
  return changed;
}

/**
 * Sequence email sent (by hand or by the tool): send date, log, status; the follow-up sequence starts from the email
 * after the call
 */
export function recordEmailSent(
  id: number,
  kind: EmailKind,
  subject: string,
  detail: string | null = null,
  recipients: string | null = null,
): number {
  markTextSent(id, kind);
  emitModuleEvent('email.sent', id, { kind, subject });
  const eventId = addEvent(
    id,
    'email_sent',
    `${TEXT_KIND_LABELS[kind]} · ${subject}${detail ? ` · ${detail}` : ''}`,
    undefined,
    undefined,
    recipients,
  );
  const row = getLeadRow(id);
  updateLead(id, {
    email_due_at: null,
    link_sent_at: row.link_sent_at ?? nowIso(),
    awaiting_since: nowIso(),
  });
  const role = roleOf(row.status);
  // Their opinion does not change because we write to them: interested or not, they stay so
  const keepsOpinion = role === 'interested' || role === 'not_interested';
  // Callback agreed with them: it still stands after the email
  const keepsCallback = isEngaged(role) || role === 'call_back' || role === 'not_interested';
  if (kind !== 'email_after_call' || isWonByModule(id) || role === 'do_not_contact') return eventId;
  if (keepsOpinion) markEmailed(row);
  updateLead(id, {
    status: keepsOpinion ? undefined : statusFor('emailed'),
    // Follow-ups have their own due date (sequence): the next call action is cleared
    next_action_at: keepsCallback ? undefined : null,
  });
  return eventId;
}

/**
 * “Do not contact”: the lead's emails, website domain (if it is their own), phone numbers and SIRET added to the list,
 * status “Do not contact”
 */
export function doNotContactLead(id: number, reason: string): void {
  const ids = leadIdentifiers(anyLeadRow(id));
  for (const email of ids.emails) addDnc('email', email, reason);
  // Website domain only if it is their own (not facebook.com for a Facebook page)
  for (const key of ids.siteKeys.filter((siteKey) => !siteKey.includes('/')))
    addDnc('domain', key, reason);
  for (const phone of ids.phones) addDnc('phone', phone, reason);
  for (const siret of ids.sirets) addDnc('siret', siret, reason);
  updateLead(id, {
    status: statusFor('do_not_contact'),
    next_action_at: null,
    email_due_at: null,
  });
}
