/** Access to leads, their collected pages, their call log and their texts. */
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
  type FollowUpOutcome,
  type FollowUpState,
  type GeneratedText,
  type JobState,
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
import { db, nowIso, transaction } from './index.js';
import { addStatus, isEngaged, keptBeside, statusesOf } from '../../shared/statuses.js';
import { defaultStatus, isStatusKey, roleOf, statusFor, type StatusKey } from './statuses.js';

export interface LeadRow {
  id: number;
  name: string | null;
  website: string | null;
  site_key: string | null;
  email: string | null;
  phone: string | null;
  phone_key: string | null;
  city: string | null;
  notes: string | null;
  source: string | null;
  /** Status key (admin statuses); its behavior: roleOf(status) */
  status: StatusKey;
  /** Its other statuses, JSON array of keys */
  also_statuses: string | null;
  /** Converted by a payment: its previous statuses (JSON), the main one first */
  converted_from: string | null;
  /** We wrote to them, waiting for their reply since */
  awaiting_since: string | null;
  next_action_at: string | null;
  /** Email to send, planned by hand */
  email_due_at: string | null;
  /** They received the link, interested or not */
  link_sent_at: string | null;
  /** Who each number or address belongs to, JSON { key: name } */
  contact_names: string | null;
  job_state: JobState;
  job_step: string | null;
  job_error: string | null;
  record_json: string | null;
  collection_json: string | null;
  siret_check_json: string | null;
  company_json: string | null;
  follow_up_stopped_at: string | null;
  follow_up_outcome: FollowUpOutcome | null;
  /** Journey, reply received by email not yet handled */
  journey: Journey;
  reply_at: string | null;
  reply_excerpt: string | null;
  /** Account the lead is assigned to */
  assigned_user_id: number | null;
  created_at: string;
  updated_at: string;
  /** Deleted and still recoverable; always null outside “Deleted clients” */
  deleted_at: string | null;
  deleted_by: number | null;
  /** Columns computed by LEAD_SELECT (missing from a raw SELECT *) */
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
  /** What we expect to sell them, JSON */
  sales_plan?: string | null;
  /** Other websites, JSON array of addresses */
  other_websites?: string | null;
  /** Other emails added by hand, JSON array of addresses */
  other_emails?: string | null;
  /** Planned appointments, JSON array */
  meetings_json?: string | null;
  /** Emails sent from Décroche whose opens are tracked, JSON */
  sent_emails_json?: string | null;
}

/** sent_emails row as the interface reads it (EmailOpens) */
const OPENS_JSON = `json_object('sentAt', sent_at, 'openedAt', opened_at, 'lastOpenedAt', last_opened_at,
    'opens', opens, 'maybeOpenedAt', maybe_opened_at)`;

/** Lead with the date of their last call */
const LEAD_SELECT = `SELECT leads.*,
  (SELECT MAX(at) FROM call_logs WHERE call_logs.lead_id = leads.id) AS last_call_at,
  (SELECT substr(note, 1, 180) FROM (
    SELECT at, note FROM call_logs WHERE call_logs.lead_id = leads.id AND note <> ''
    UNION ALL
    SELECT at, detail FROM lead_events WHERE lead_events.lead_id = leads.id
      AND kind IN ('note', 'meeting_held') AND detail <> '')
    ORDER BY at DESC LIMIT 1) AS last_note,
  (SELECT MAX(at) FROM lead_events WHERE lead_events.lead_id = leads.id
    AND kind IN ('email_reply', 'message_sent', 'meeting_held')) AS last_message_at,
  (SELECT json_group_object(kind, sent_at) FROM texts
    WHERE texts.lead_id = leads.id AND sent_at IS NOT NULL) AS sent_json,
  (SELECT status FROM email_sequences WHERE email_sequences.lead_id = leads.id
    ORDER BY email_sequences.id DESC LIMIT 1) AS auto_sequence_status,
  (SELECT name FROM users WHERE users.id = leads.assigned_user_id) AS assigned_user_name,
  (SELECT json_group_array(tag_id) FROM lead_tag_links WHERE lead_tag_links.lead_id = leads.id) AS tag_ids_json,
  (SELECT json_group_array(json_object('id', id, 'at', at, 'place', place, 'contactName', contact_name, 'note', note))
    FROM (SELECT * FROM meetings WHERE meetings.lead_id = leads.id AND status = 'planned' ORDER BY at, id)) AS meetings_json,
  (SELECT json_object('sent', COUNT(*) OVER (), 'opened', SUM(opened_at IS NOT NULL) OVER (), 'maybe', SUM(opened_at IS NULL AND maybe_opened_at IS NOT NULL) OVER (), 'last', ${OPENS_JSON})
    FROM sent_emails WHERE sent_emails.lead_id = leads.id AND sent_at IS NOT NULL AND tracked = 1
    ORDER BY sent_at DESC LIMIT 1) AS sent_emails_json
  FROM live_leads AS leads`;

export { NotFoundError };

const parseJson = <T>(value: string | null): T | null => (value ? (JSON.parse(value) as T) : null);

export function getLeadRow(id: number): LeadRow {
  const row = db().prepare(`${LEAD_SELECT} WHERE id = ?`).get(id) as LeadRow | undefined;
  if (!row) throw new NotFoundError();
  return row;
}

/** Even if deleted: a “stop” or a bounced email still counts */
function anyLeadRow(id: number): LeadRow {
  const row = db().prepare('SELECT * FROM leads WHERE id = ?').get(id) as LeadRow | undefined;
  if (!row) throw new NotFoundError();
  return row;
}

export const isLiveLead = (id: number): boolean =>
  !!db().prepare('SELECT 1 FROM live_leads WHERE id = ?').get(id);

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
const CLOSED_ROLES: LeadStatus[] = ['converti', 'pas_interesse', 'ne_plus_contacter'];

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

/** “Assigned to” SQL condition */
function assignedClause(
  assignedTo: LeadFilter['assignedTo'],
  params: (string | number)[],
): string | null {
  if (assignedTo === undefined) return null;
  if (assignedTo === 'none') return 'assigned_user_id IS NULL';
  params.push(assignedTo);
  return 'assigned_user_id = ?';
}

export function listLeads(filter: LeadFilter): LeadSummary[] {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  const assigned = assignedClause(filter.assignedTo, params);
  if (assigned) clauses.push(assigned);
  if (filter.status) {
    clauses.push('status = ?');
    params.push(filter.status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db()
    .prepare(
      `${LEAD_SELECT} ${where} ORDER BY COALESCE(next_action_at, '9999') ASC, updated_at DESC LIMIT 2000`,
    )
    .all(...params) as unknown as LeadRow[];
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
  return (
    db()
      .prepare('SELECT id, site_key, email, other_emails, phone_key FROM live_leads AS leads')
      .all() as {
      id: number;
      site_key: string | null;
      email: string | null;
      other_emails: string | null;
      phone_key: string | null;
    }[]
  ).map((row) => ({
    id: row.id,
    siteKey: row.site_key,
    email: row.email,
    otherEmails: parseEmails(row.other_emails),
    phoneKey: row.phone_key,
  }));
}

/** Address → client, with all those of each record; on a tie, the one we write to at that address */
export function leadsByEmail(): Map<string, number> {
  const rows = db()
    .prepare(
      `SELECT id, email, other_emails, json_extract(record_json, '$.emails') AS record_emails
       FROM live_leads AS leads ORDER BY id`,
    )
    .all() as {
    id: number;
    email: string | null;
    other_emails: string | null;
    record_emails: string | null;
  }[];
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
  return (
    db().prepare('SELECT id, name, city, site_key FROM live_leads AS leads').all() as {
      id: number;
      name: string | null;
      city: string | null;
      site_key: string | null;
    }[]
  ).map((row) => ({ id: row.id, name: row.name, city: row.city, siteKey: row.site_key }));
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
  const result = db()
    .prepare(
      `INSERT INTO leads (name, website, site_key, email, phone, phone_key, city, notes, source, status, journey,
         assigned_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.name,
      input.website,
      siteKey(input.website),
      normalizeEmail(input.email),
      input.phone,
      normalizePhone(input.phone),
      input.city,
      input.notes,
      input.source,
      // Status of new leads chosen by the admin
      defaultStatus(),
      input.journey ?? 'call_first',
      input.assignedUserId === undefined ? currentUserId() : input.assignedUserId,
      now,
      now,
    );
  const id = Number(result.lastInsertRowid);
  emitModuleEvent('lead.created', id, { source: input.source });
  return id;
}

type Updatable = Partial<{
  name: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  notes: string | null;
  status: StatusKey;
  also_statuses: string;
  converted_from: string | null;
  awaiting_since: string | null;
  next_action_at: string | null;
  email_due_at: string | null;
  job_state: JobState;
  job_step: string | null;
  job_error: string | null;
  record_json: string | null;
  collection_json: string | null;
  siret_check_json: string | null;
  company_json: string | null;
  follow_up_stopped_at: string | null;
  follow_up_outcome: FollowUpOutcome | null;
  journey: Journey;
  reply_at: string | null;
  reply_excerpt: string | null;
  assigned_user_id: number | null;
  sales_plan: string | null;
  other_websites: string | null;
  other_emails: string | null;
  link_sent_at: string | null;
  contact_names: string | null;
}>;

/** The first number: without a record, a second one may follow in the same field */
const phoneKey = (phone: string | null) => normalizePhone(phoneList([phone ?? ''])[0]);

/**
 * Recomputes the missing website and number keys: changing stage or date erased them, and the import no longer
 * recognized these clients. At startup, without touching anything else.
 */
export function restoreKeys(): number {
  const rows = db()
    .prepare(
      `SELECT id, website, phone FROM live_leads AS leads
       WHERE (website IS NOT NULL AND site_key IS NULL) OR (phone IS NOT NULL AND phone_key IS NULL)`,
    )
    .all() as { id: number; website: string | null; phone: string | null }[];
  const update = db().prepare(
    'UPDATE leads SET site_key = COALESCE(site_key, ?), phone_key = COALESCE(phone_key, ?) WHERE id = ?',
  );
  return transaction(() => {
    let restored = 0;
    for (const row of rows) {
      const [site, phone] = [siteKey(row.website), phoneKey(row.phone)];
      if (!site && !phone) continue;
      update.run(site, phone, row.id);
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
      addStatus(allStatuses(row), statusFor('lien_envoye'), roleOf).slice(1),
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
  const emailed = (keys: string[]) => keys.some((key) => roleOf(key) === 'lien_envoye');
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
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  // A missing field does not erase the key used to recognize this client
  if (fields.website !== undefined) entries.push(['site_key', siteKey(fields.website)]);
  if (fields.email !== undefined) {
    const index = entries.findIndex(([key]) => key === 'email');
    entries[index] = ['email', normalizeEmail(fields.email)];
  }
  if (fields.phone !== undefined) entries.push(['phone_key', phoneKey(fields.phone)]);
  entries.push(['updated_at', nowIso()]);
  const sets = entries.map(([key]) => `${key} = ?`).join(', ');
  db()
    .prepare(`UPDATE leads SET ${sets} WHERE id = ?`)
    .run(...entries.map(([, value]) => value as string | null), id);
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
    .prepare(
      `SELECT leads.id, COALESCE(leads.name, leads.website, leads.email, leads.phone) AS name, leads.city, leads.website,
         leads.deleted_at, users.name AS deleted_by_name
       FROM leads LEFT JOIN users ON users.id = leads.deleted_by
       WHERE leads.deleted_at IS NOT NULL${scope === null ? '' : ' AND leads.assigned_user_id = ?'}
       ORDER BY leads.deleted_at DESC, leads.id DESC`,
    )
    .all(...(scope === null ? [] : [scope])) as unknown as TrashedRow[];
}

export function trashLead(id: number, userId: number | null): void {
  db()
    .prepare('UPDATE leads SET deleted_at = ?, deleted_by = ? WHERE id = ?')
    .run(nowIso(), userId, id);
  emitModuleEvent('lead.trashed', id, {});
}

export function restoreLead(id: number): void {
  db()
    .prepare(
      // A site reading cut off by the deletion does not resume on its own
      `UPDATE leads SET deleted_at = NULL, deleted_by = NULL,
         job_state = CASE WHEN job_state IN ('queued', 'running') THEN 'idle' ELSE job_state END, job_step = NULL
       WHERE id = ?`,
    )
    .run(id);
  emitModuleEvent('lead.restored', id, {});
}

/** No way back, and only if already deleted */
export function eraseLead(id: number): void {
  const { changes } = db()
    .prepare('DELETE FROM leads WHERE id = ? AND deleted_at IS NOT NULL')
    .run(id);
  if (changes) emitModuleEvent('lead.deleted', id, {});
}

export function replacePages(
  leadId: number,
  pages: { url: string; title: string | null; text: string }[],
): void {
  const database = db();
  database.prepare('DELETE FROM pages WHERE lead_id = ?').run(leadId);
  const insert = database.prepare(
    'INSERT INTO pages (lead_id, url, title, text, fetched_at) VALUES (?, ?, ?, ?, ?)',
  );
  const now = nowIso();
  for (const page of pages) insert.run(leadId, page.url, page.title, page.text, now);
}

export function getPages(leadId: number): { url: string; title: string | null; text: string }[] {
  return db()
    .prepare('SELECT url, title, text FROM pages WHERE lead_id = ? ORDER BY id')
    .all(leadId) as {
    url: string;
    title: string | null;
    text: string;
  }[];
}

/** Logged call by the current account; returns its identifier (refusal reason attached) */
export function addCall(
  leadId: number,
  outcome: CallOutcome,
  note: string | null,
  includeInAi = true,
): number {
  emitModuleEvent('call.logged', leadId, { outcome });
  const result = db()
    .prepare(
      'INSERT INTO call_logs (lead_id, at, outcome, note, user_id, include_in_ai) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(leadId, nowIso(), outcome, note, currentUserId(), includeInAi ? 1 : 0);
  return Number(result.lastInsertRowid);
}

export function getCalls(leadId: number): CallLogEntry[] {
  return db()
    .prepare(
      `SELECT call_logs.id, call_logs.at, call_logs.outcome, call_logs.note, users.name AS userName
       FROM call_logs LEFT JOIN users ON users.id = call_logs.user_id
       WHERE call_logs.lead_id = ? ORDER BY call_logs.at DESC`,
    )
    .all(leadId) as unknown as CallLogEntry[];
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
  const result = db()
    .prepare(
      `INSERT INTO lead_events (lead_id, at, kind, detail, user_id, include_in_ai, recipients)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(leadId, at, kind, detail, currentUserId(), includeInAi ? 1 : 0, recipients || null);
  return Number(result.lastInsertRowid);
}

/** Removes a note written in the conversation; other events stay */
export function deleteNote(leadId: number, eventId: number): void {
  const result = db()
    .prepare("DELETE FROM lead_events WHERE id = ? AND lead_id = ? AND kind = 'note'")
    .run(eventId, leadId);
  if (result.changes === 0) throw new NotFoundError('Note introuvable');
}

/** Removes the latest event of this kind: the action that wrote it is undone */
export function removeLastEvent(leadId: number, kind: LeadEventKind): void {
  db()
    .prepare(
      `DELETE FROM lead_events WHERE id =
         (SELECT id FROM lead_events WHERE lead_id = ? AND kind = ? ORDER BY at DESC, id DESC LIMIT 1)`,
    )
    .run(leadId, kind);
}

export function getEvents(leadId: number): LeadEvent[] {
  const rows = db()
    .prepare(
      `SELECT lead_events.id, lead_events.at, lead_events.kind, lead_events.detail, lead_events.recipients,
              lead_events.include_in_ai AS included, users.name AS userName,
              (SELECT ${OPENS_JSON} FROM sent_emails WHERE event_id = lead_events.id AND tracked = 1) AS opensJson
       FROM lead_events LEFT JOIN users ON users.id = lead_events.user_id
       WHERE lead_events.lead_id = ? ORDER BY lead_events.at DESC, lead_events.id DESC`,
    )
    .all(leadId) as unknown as (Omit<LeadEvent, 'includeInAi' | 'opens'> & {
    included: number;
    opensJson: string | null;
  })[];
  return rows.map(({ included, opensJson, ...event }) => ({
    ...event,
    includeInAi: included === 1,
    opens: parseJson<EmailOpens>(opensJson),
  }));
}

interface TextRow {
  variant: EmailVariant | null;
  kind: TextKind;
  subject: string | null;
  body: string;
  language: TextLanguage;
  generated_at: string;
  edited: number;
  sent_at: string | null;
  context: EmailContext | null;
}

export function getTexts(leadId: number): GeneratedText[] {
  const rows = db()
    .prepare(
      'SELECT kind, subject, body, language, generated_at, edited, sent_at, variant, context FROM texts WHERE lead_id = ?',
    )
    .all(leadId) as unknown as TextRow[];
  return rows.map((row) => ({
    kind: row.kind,
    subject: row.subject,
    body: row.body,
    language: row.language,
    generatedAt: row.generated_at,
    edited: row.edited === 1,
    sentAt: row.sent_at,
    variant: row.variant ?? null,
    context: row.context,
  }));
}

export function saveGeneratedText(
  leadId: number,
  kind: TextKind,
  text: { subject: string | null; body: string; language: TextLanguage },
): void {
  db()
    .prepare(
      `INSERT INTO texts (lead_id, kind, subject, body, language, generated_at, edited, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL)
       ON CONFLICT (lead_id, kind) DO UPDATE SET subject = excluded.subject, body = excluded.body,
         language = excluded.language, generated_at = excluded.generated_at, edited = 0`,
    )
    .run(leadId, kind, text.subject, text.body, text.language, nowIso());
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
    const insert = db().prepare(
      `INSERT INTO text_variants (lead_id, kind, variant, subject, body, language, generated_at, context)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (lead_id, kind, variant) DO UPDATE SET subject = excluded.subject, body = excluded.body,
         language = excluded.language, generated_at = excluded.generated_at, context = excluded.context`,
    );
    const now = nowIso();
    for (const variant of EMAIL_VARIANTS) {
      const text = variants[variant];
      insert.run(leadId, kind, variant, text.subject, text.body, language, now, context);
    }
  });
}

export function getVariants(leadId: number): TextVariant[] {
  const rows = db()
    .prepare(
      'SELECT kind, variant, subject, body, language, generated_at, context FROM text_variants WHERE lead_id = ?',
    )
    .all(leadId) as unknown as {
    kind: EmailKind;
    variant: EmailVariant;
    subject: string;
    body: string;
    language: TextLanguage;
    generated_at: string;
    context: EmailContext | null;
  }[];
  return rows.map((row) => ({
    kind: row.kind,
    variant: row.variant,
    subject: row.subject,
    body: row.body,
    language: row.language,
    generatedAt: row.generated_at,
    context: row.context,
  }));
}

/** The chosen proposal becomes the email to send (its send date, if any, is kept) */
export function chooseVariant(leadId: number, kind: EmailKind, variant: EmailVariant): void {
  const chosen = getVariants(leadId).find((item) => item.kind === kind && item.variant === variant);
  if (!chosen) throw new NotFoundError('Proposition introuvable : rédige les propositions d’abord');
  db()
    .prepare(
      `INSERT INTO texts (lead_id, kind, subject, body, language, generated_at, edited, sent_at, variant, context)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
       ON CONFLICT (lead_id, kind) DO UPDATE SET subject = excluded.subject, body = excluded.body,
         language = excluded.language, generated_at = excluded.generated_at, edited = 0, variant = excluded.variant,
         context = excluded.context`,
    )
    .run(
      leadId,
      kind,
      chosen.subject,
      chosen.body,
      chosen.language,
      chosen.generatedAt,
      variant,
      chosen.context,
    );
}

export function editText(
  leadId: number,
  kind: TextKind,
  text: { subject: string | null; body: string },
  /** The lead's situation: saving counts as proofreading; null for the call script */
  context: EmailContext | null,
  language?: TextLanguage,
): void {
  const result = db()
    .prepare(
      `UPDATE texts SET
         edited_by_user_id = CASE WHEN subject IS ? AND body = ? THEN edited_by_user_id ELSE ? END,
         edited = CASE WHEN subject IS ? AND body = ? THEN edited ELSE 1 END,
         subject = ?, body = ?, context = ?
       WHERE lead_id = ? AND kind = ?`,
    )
    .run(
      text.subject,
      text.body,
      currentUserId(),
      text.subject,
      text.body,
      text.subject,
      text.body,
      context,
      leadId,
      kind,
    );
  if (result.changes > 0) return;
  // Nothing drafted: the text is written by hand
  db()
    .prepare(
      `INSERT INTO texts (lead_id, kind, subject, body, language, generated_at, edited, sent_at, edited_by_user_id, context)
       VALUES (?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
    )
    .run(
      leadId,
      kind,
      text.subject,
      text.body,
      language ?? 'fr',
      nowIso(),
      currentUserId(),
      context,
    );
}

export function markTextSent(leadId: number, kind: TextKind): void {
  const result = db()
    .prepare('UPDATE texts SET sent_at = ? WHERE lead_id = ? AND kind = ?')
    .run(nowIso(), leadId, kind);
  if (result.changes === 0) throw new NotFoundError('Texte introuvable');
}

/** Number of leads per status; `assignedTo`: only those of one account (salesperson) */
export function statusCounts(assignedTo?: number): Record<string, number> {
  const params: number[] = [];
  const where = assignedTo === undefined ? '' : 'WHERE assigned_user_id = ?';
  if (assignedTo !== undefined) params.push(assignedTo);
  const rows = db()
    .prepare(`SELECT status, COUNT(*) AS n FROM live_leads AS leads ${where} GROUP BY status`)
    .all(...params) as {
    status: string;
    n: number;
  }[];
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
      addEvent(id, 'assigned', user ? `À ${user.name}` : 'Plus attribué à personne');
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
  const keepsOpinion = role === 'interesse' || role === 'pas_interesse';
  // Callback agreed with them: it still stands after the email
  const keepsCallback = isEngaged(role) || role === 'rappeler' || role === 'pas_interesse';
  if (kind !== 'email_after_call' || isWonByModule(id) || role === 'ne_plus_contacter')
    return eventId;
  if (keepsOpinion) markEmailed(row);
  updateLead(id, {
    status: keepsOpinion ? undefined : statusFor('lien_envoye'),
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
    status: statusFor('ne_plus_contacter'),
    next_action_at: null,
    email_due_at: null,
  });
}
