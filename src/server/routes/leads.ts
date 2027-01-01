import { and, asc, eq, gte } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';

import type { StatusNote } from '../../shared/status-notes.js';
import { STATUS_NOTE_MAX } from '../../shared/status-notes.js';
import { languageOf } from '../../shared/email-tracking.js';
import { emailContextOf, JOURNEYS, type EmailContext } from '../../shared/outbox.js';
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOMES,
  EMAIL_VARIANTS,
  FOLLOW_UP_OUTCOMES,
  isEmailKind,
  TEXT_KINDS,
  type CallOutcome,
  type EmailKind,
  type LeadDetail,
  type LeadStatus,
  type TextKind,
} from '../../shared/types.js';
import { assertContactable, blockingReasons } from '../db/dnc.js';
import { afterFollowUpOutcome } from '../../shared/follow-up.js';
import { contactKey } from '../../shared/contacts.js';
import { formatPhone, phoneList } from '../../shared/phones.js';
import { safeUrl } from '../../shared/safe-url.js';
import { config } from '../config.js';
import { db, nowIso, transaction } from '../db/index.js';
import { listProducts } from '../db/products.js';
import { callLogs, pages } from '../db/schema/index.js';
import { setLeadTags } from '../db/tags.js';
import { keepAiSearch, listViews } from '../db/views.js';
import {
  AI_SEARCH_MODES,
  EMPTY_FILTERS,
  ViewFiltersSchema,
  type LeadView,
} from '../../shared/views.js';
import { userId } from './views.js';
import { parseSalesPlan } from './sales.js';
import { changedWebsites, parseWebsiteChange } from './websites.js';
import {
  addCall,
  allStatuses,
  addEvent,
  chooseVariant,
  deleteNote,
  doNotContactLead,
  editText,
  getCalls,
  getEvents,
  getLeadRow,
  getTexts,
  getVariants,
  leadCollection,
  leadFollowUp,
  changeLeadEmails,
  leadEmails,
  leadIdentifiers,
  leadRecord,
  leadCompany,
  leadSiretCheck,
  assignLeads,
  listLeads,
  markEmailed,
  recordEmailSent,
  saveGeneratedText,
  saveVariants,
  statusFields,
  toSummary,
  updateLead,
  type LeadFilter,
  type LeadRow,
} from '../db/leads.js';
import { leadParamGuard, requireAdmin } from '../services/accounts/access.js';
import { currentUser, salesScope } from '../services/accounts/context.js';
import { assertAssignableUser } from '../services/accounts/index.js';
import { getUserRow } from '../services/accounts/store.js';
import { addStatus, keepsStatus, removeStatus, type StatusRole } from '../../shared/statuses.js';
import { ConflictError } from '../lib/errors.js';
import { MAX_EMAILS, type EmailChange } from '../lib/emails.js';
import {
  beforeLeadOpens,
  isWonByModule,
  moduleDetails,
  moduleDefaults,
  usableEmailLinks,
} from '../modules/registry.js';
import { emitModuleEvent } from '../modules/queue.js';
import { normalizeEmail, normalizePhone, normalizeUrl } from '../../shared/normalize.js';
import { leadCostUsd } from '../services/budget/index.js';
import { LeadRecordSchema } from '../services/extractor/schema.js';
import { leadsCsv } from '../services/leads-export.js';
import { enqueueJob } from '../services/jobs/index.js';
import { undoAction, withUndo, type UndoableResult } from '../services/undo/index.js';
import {
  defaultStatus,
  isStatusKey,
  roleOf,
  statusFor,
  statusLabel,
  type StatusKey,
} from '../db/statuses.js';
import { emailSender } from '../services/senders/index.js';
import { sendNow } from '../services/outbox/deliver.js';
import { emailToWrite, recipientsOf, resolvedEmail } from '../services/senders/compose.js';
import { automaticSendingReady, leadSequenceView } from '../services/outbox/index.js';
import { CLOSED_FOR_SENDING, stopOpenSequence } from '../services/outbox/sequences.js';
import { mailboxesFor, openSequence } from '../services/outbox/store.js';
import { leadHistory } from '../services/leads/history.js';
import { searchClientRecords, suggestClientFilters } from '../services/leads/ai-search.js';
import { findLeadCompany, saveLeadCompany } from '../services/leads/company.js';
import { trashClient } from '../services/leads/trash.js';
import { companyByNumber } from './company.js';
import { businessProfile } from '../services/ai-instructions/business.js';
import { writeCallScript, writeEmailVariants, writeFreeEmail } from '../services/writer/index.js';
import { teamLanguage } from '../services/ai-instructions/language.js';
import { textLanguage } from '../services/writer/language.js';
import { BadRequestError, idParam, parseBody, parseId } from './http.js';
import { usualKind } from '../../shared/trade.js';

export const leadsRouter = Router();
leadsRouter.param('id', leadParamGuard);

/** Mailboxes the signed-in person can write to them from */
const sendFrom = (id: number): LeadDetail['sendFrom'] =>
  automaticSendingReady()
    ? mailboxesFor(id, currentUser()).map((box) => ({
        id: box.id,
        address: box.address,
        displayName: box.display_name,
      }))
    : [];

function phoneToCall(row: LeadRow): string | null {
  const record = leadRecord(row);
  const raw = row.phone ?? record?.phones[0] ?? null;
  if (!raw) return null;
  const normalized = normalizePhone(raw, record?.country);
  return normalized?.startsWith('+') ? normalized : raw;
}

/**
 * All the lead's numbers: the one from the imported file, then those from the record, without duplicates once
 * normalized
 */
function phonesToCall(row: LeadRow): LeadDetail['phonesToCall'] {
  const record = leadRecord(row);
  const country = record?.country ?? null;
  const seen = new Set<string>();
  const phones: LeadDetail['phonesToCall'] = [];
  for (const raw of phoneList([row.phone ?? '', ...(record?.phones ?? [])])) {
    const normalized = normalizePhone(raw, country);
    const dial = normalized?.startsWith('+') ? normalized : raw;
    const key = normalized ?? raw;
    if (seen.has(key)) continue;
    seen.add(key);
    phones.push({ dial, label: formatPhone(raw, country) });
  }
  return phones;
}

export function leadDetail(id: number): LeadDetail {
  const row = getLeadRow(id);
  return {
    ...toSummary(row),
    notes: row.notes,
    source: row.source,
    createdAt: row.created_at,
    record: leadRecord(row),
    collection: leadCollection(row),
    siretCheck: leadSiretCheck(row),
    company: leadCompany(row),
    calls: getCalls(id),
    texts: getTexts(id),
    costUsd: leadCostUsd(id),
    blockedBy: blockingReasons(leadIdentifiers(row)),
    phoneToCall: phoneToCall(row),
    phonesToCall: phonesToCall(row),
    emailToWrite: emailToWrite(row),
    emails: leadEmails(row),
    events: getEvents(id),
    variants: getVariants(id),
    sequence: leadFollowUp(row),
    senderName: config.senderName ?? moduleDefaults().senderName ?? '',
    autoSequenceDetail: leadSequenceView(id),
    automaticSending: automaticSendingReady(),
    sendFrom: sendFrom(id),
    modules: moduleDetails(id),
  };
}

const ListQuery = z.object({
  /** Key of a status */
  status: z.string().max(40).optional(),
  q: z.string().max(200).optional(),
  /** Admin: “Assigned to” an account (identifier) or nobody (`none`) */
  assignedTo: z.union([z.literal('none'), z.coerce.number().int().positive()]).optional(),
});

/** List filter: a salesperson only sees their leads, whatever filter is requested */
function scopedFilter(filter: LeadFilter): LeadFilter {
  const scope = salesScope();
  return scope === null ? filter : { ...filter, assignedTo: scope };
}

leadsRouter.get('/', (req, res) => {
  const query = parseBody(ListQuery, req.query);
  res.json(listLeads(scopedFilter(query)));
});

leadsRouter.post('/ai-search', async (req, res) => {
  const { query, mode } = parseBody(
    z.object({ query: z.string().trim().min(1).max(1000), mode: z.enum(AI_SEARCH_MODES) }),
    req.body,
  );
  // Before the paid call: without an account, the search could not be kept
  const owner = userId();
  const scope = salesScope();
  let view: LeadView;
  if (mode === 'filters') {
    const filters = await suggestClientFilters(query, scope);
    if (JSON.stringify(ViewFiltersSchema.parse(filters)) === JSON.stringify(EMPTY_FILTERS))
      throw new BadRequestError('No filter matches. Try searching the records instead.');
    view = keepAiSearch(owner, { query, mode, matches: [], reviewed: 0, available: 0 }, filters);
  } else view = keepAiSearch(owner, { query, mode, ...(await searchClientRecords(query, scope)) });
  res.json({ view, views: listViews(owner) });
});

/** Assigns leads to an active account, or to nobody (admin) */
leadsRouter.post('/assign', requireAdmin, (req, res) => {
  const body = parseBody(
    z.object({
      ids: z.array(z.number().int().positive()).min(1).max(2000),
      userId: z.number().int().positive().nullable(),
    }),
    req.body,
  );
  for (const id of body.ids) getLeadRow(id);
  let user: { id: number; name: string } | null = null;
  if (body.userId !== null) {
    assertAssignableUser(body.userId);
    const row = getUserRow(body.userId);
    user = { id: row.id, name: row.name };
  }
  const changed = assignLeads(body.ids, user);
  res.json({ changed: changed.length, leads: body.ids.map((id) => toSummary(getLeadRow(id))) });
});

/** CSV of the displayed leads, reserved for the admin like other lead exports */
leadsRouter.post('/export', requireAdmin, (req, res) => {
  const { ids } = parseBody(
    z.object({ ids: z.array(z.number().int().positive()).min(1).max(5000) }),
    req.body,
  );
  res.json({ csv: leadsCsv(ids) });
});

leadsRouter.get('/:id', async (req, res) => {
  const id = idParam(req);
  // A module can renew what expires (a preview link…); a failure does not block the record
  await beforeLeadOpens(id);
  res.json(leadDetail(id));
});

const nullableText = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .transform((value) => (value && value.trim() ? value.trim() : null));

const PatchSchema = z.object({
  name: nullableText(120).optional(),
  website: nullableText(300).optional(),
  email: nullableText(254).optional(),
  /** Without a record, several numbers can fit in this field */
  phone: nullableText(160).optional(),
  city: nullableText(120).optional(),
  notes: nullableText(5000).optional(),
  /** Key of an admin status */
  status: z
    .string()
    .max(40)
    .refine((key) => isStatusKey(key), 'Unknown status: reload the page.')
    .optional(),
  /** `status` is checked alongside the others, instead of replacing them */
  addStatus: z.boolean().optional(),
  /** Unchecks one of their statuses */
  removeStatus: z.string().max(40).optional(),
  /** Their file is closed: we no longer wait for their reply */
  stopWaiting: z.literal(true).optional(),
  nextActionAt: z.string().datetime({ offset: true }).nullable().optional(),
  emailDueAt: z.string().datetime({ offset: true }).nullable().optional(),
  /**
   * They received the link: checked by hand when it went out other than through the application. A date: on that day
   */
  linkSent: z.union([z.boolean(), z.string().datetime({ offset: true })]).optional(),
  /** Stage chosen on purpose: it replaces “Interested”, and no call is logged */
  exact: z.boolean().optional(),
  /** Journey */
  journey: z.enum(JOURNEYS).optional(),
  /** Refusal reason, with the move to “Not interested” */
  statusNote: z
    .object({
      note: z.string().trim().min(1).max(STATUS_NOTE_MAX),
      includeInAi: z.boolean(),
    })
    .optional(),
});

/** Statuses that are the outcome of a call: moving to one by hand counts a call */
const CALL_RESULT_ROLES: readonly string[] = CALL_OUTCOMES.filter((outcome) => outcome !== 'other');
/** Window in which an already logged call covers the status change (no duplicate) */
const CALL_DEDUP_MS = 10 * 60_000;

/**
 * Moving a lead to “No answer”, “Call back”, “Interested” or “Not interested” from the status menu means we just called
 * them: the call is logged for the Calls page, unless it already was just before.
 */
function callFromStatus(leadId: number, role: string): number | null {
  if (!CALL_RESULT_ROLES.includes(role)) return null;
  const since = new Date(Date.now() - CALL_DEDUP_MS).toISOString();
  const recent = db()
    .select({ id: callLogs.id })
    .from(callLogs)
    .where(and(eq(callLogs.lead_id, leadId), gte(callLogs.at, since)))
    .limit(1)
    .get();
  if (recent) return null;
  return addCall(leadId, role as CallOutcome, null);
}

leadsRouter.patch('/:id', (req, res) => {
  const id = idParam(req);
  const undoId = changeLead(id, req.body);
  res.json({ ...leadDetail(id), undoId });
});

/**
 * Corrects a client or changes their stage, with everything that entails. Returns what is needed to undo a stage
 * change.
 */
export function changeLead(id: number, changes: unknown): number | undefined {
  const before = getLeadRow(id);
  const previousStatus = before.status;
  const body = parseBody(PatchSchema, changes);
  if (body.website && !normalizeUrl(body.website))
    throw new BadRequestError('Invalid website address');
  if (body.email && !normalizeEmail(body.email)) throw new BadRequestError('Invalid email address');
  const role = body.status ? roleOf(body.status) : null;
  // An interested lead that we must call back stays interested
  const kept = !!role && !body.exact && keepsStatus(roleOf(previousStatus), role);
  const closes = !!role && (CLOSED_FOR_SENDING as readonly string[]).includes(role);
  const added = !!body.status && !!body.addStatus;
  const keys = added
    ? addStatus(allStatuses(before), body.status!, roleOf)
    : body.removeStatus
      ? removeStatus(allStatuses(before), body.removeStatus, defaultStatus())
      : null;
  const apply = (): UndoableResult => {
    updateLead(id, {
      name: body.name,
      website: body.website === undefined ? undefined : body.website && normalizeUrl(body.website),
      email: body.email,
      phone: body.phone,
      city: body.city,
      notes: body.notes,
      ...(keys
        ? statusFields(keys)
        : { status: kept ? undefined : (body.status as StatusKey | undefined) }),
      // A refusal clears what was planned, unless a date is given again in the same action
      next_action_at:
        body.nextActionAt ??
        (kept && role === 'no_answer' ? retryAt(new Date()) : closes ? null : body.nextActionAt),
      email_due_at: body.emailDueAt ?? (closes ? null : body.emailDueAt),
      link_sent_at:
        body.linkSent === true ? nowIso() : body.linkSent === false ? null : body.linkSent,
      journey: body.journey,
      awaiting_since: body.stopWaiting ? null : undefined,
    });
    // Lead closed by hand: the automatic sequence stops. Depending on the status behavior
    if (closes) stopOpenSequence(id, role === 'do_not_contact' ? 'do_not_contact' : 'lead_closed');
    const callId =
      role && !body.exact && role !== roleOf(previousStatus) ? callFromStatus(id, role) : null;
    const refusal = role === 'not_interested';
    const note: StatusNote | null =
      body.status && body.status !== previousStatus && body.statusNote
        ? { ...body.statusNote, label: statusLabel(body.status), refusal }
        : null;
    const eventId = note
      ? addEvent(id, 'status_note', JSON.stringify(note), undefined, note.includeInAi)
      : null;
    const refused = refusal && (!!note || roleOf(previousStatus) !== 'not_interested');
    if (refused)
      emitModuleEvent('lead.refused', id, {
        source: callId ? 'call' : 'manual',
        callId,
        eventId,
        note: note?.includeInAi ? note.note : null,
      });
    return {
      callIds: callId ? [callId] : [],
      eventIds: eventId ? [eventId] : [],
      refused,
    };
  };
  // A stage change is undone like a logged call
  if ((body.status && body.status !== previousStatus) || body.removeStatus || body.stopWaiting)
    return withUndo(id, statusLabel(body.status ?? body.removeStatus ?? previousStatus), apply);
  transaction(apply);
  return undefined;
}

leadsRouter.delete('/:id', (req, res) => {
  trashClient(idParam(req));
  res.json({ ok: true });
});

leadsRouter.post('/:id/collect', (req, res) => {
  const id = idParam(req);
  const { mode } = parseBody(
    z.object({ mode: z.enum(['collect', 'extract']).default('collect') }),
    req.body ?? {},
  );
  getLeadRow(id);
  enqueueJob(id, mode);
  res.json(leadDetail(id));
});

leadsRouter.put('/:id/record', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const record = parseBody(LeadRecordSchema, req.body);
  updateLead(id, {
    record_json: JSON.stringify(record),
    name: record.name ?? row.name,
    city: record.city ?? row.city,
  });
  res.json(leadDetail(id));
});

/** Lead tags: replaces the whole list */
leadsRouter.put('/:id/tags', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  const { tagIds } = parseBody(
    z.object({ tagIds: z.array(z.number().int().positive()).max(50) }),
    req.body,
  );
  setLeadTags(id, tagIds);
  res.json(leadDetail(id));
});

/** Removes a number, from the import as from the record: kept on one side, it would come back in the list */
leadsRouter.post('/:id/phones/remove', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const { phone } = parseBody(z.object({ phone: z.string().trim().min(1).max(60) }), req.body);
  const record = leadRecord(row);
  const keyOf = (raw: string) => normalizePhone(raw, record?.country) ?? raw;
  const others = (phones: string[]) =>
    phoneList(phones).filter((raw) => keyOf(raw) !== keyOf(phone));
  const inRecord = others(record?.phones ?? []);
  updateLead(id, {
    phone: others([row.phone ?? ''])[0] ?? inRecord[0] ?? null,
    ...(record ? { record_json: JSON.stringify({ ...record, phones: inRecord }) } : {}),
  });
  res.json(leadDetail(id));
});

/** Their email addresses: adds one, removes one, or chooses the one we write to */
const EmailText = z.string().trim().min(1).max(254);
const EmailChangeBody = z.union([
  z.object({ add: EmailText }).strict(),
  z.object({ remove: EmailText }).strict(),
  z.object({ main: EmailText }).strict(),
]);
function parseEmailChange(raw: unknown): EmailChange {
  const [[kind, text]] = Object.entries(parseBody(EmailChangeBody, raw)) as [[string, string]];
  const email = normalizeEmail(text);
  if (!email) throw new BadRequestError('Invalid email address');
  return { [kind]: email } as EmailChange;
}
leadsRouter.patch('/:id/emails', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const change = parseEmailChange(req.body);
  const known = leadEmails(row);
  if ('add' in change) {
    if (known.includes(change.add))
      throw new BadRequestError('This address is already on the profile.');
    if (known.length >= MAX_EMAILS) throw new BadRequestError(`At most ${MAX_EMAILS} addresses.`);
  }
  changeLeadEmails(row, change);
  res.json(leadDetail(id));
});

/** Who this number or address belongs to: “Anne”, “Justine”. Empty: the name is cleared. */
leadsRouter.put('/:id/contact-names', (req, res) => {
  const id = idParam(req);
  const { contact, name } = parseBody(
    z.object({ contact: z.string().trim().min(1).max(254), name: nullableText(80) }),
    req.body,
  );
  const names = { ...toSummary(getLeadRow(id)).contactNames };
  if (name) names[contactKey(contact)] = name;
  else delete names[contactKey(contact)];
  updateLead(id, { contact_names: JSON.stringify(names) });
  res.json(leadDetail(id));
});

/** Lead's other websites: adds or removes a link */
leadsRouter.patch('/:id/websites', (req, res) => {
  const id = idParam(req);
  const { website, otherWebsites } = toSummary(getLeadRow(id));
  const change = parseWebsiteChange(req.body);
  updateLead(id, { other_websites: changedWebsites(website, otherWebsites, change) });
  res.json(leadDetail(id));
});

/** What we expect to sell them */
leadsRouter.put('/:id/sales-plan', (req, res) => {
  const id = idParam(req);
  const { salesPlan } = toSummary(getLeadRow(id));
  updateLead(id, { sales_plan: parseSalesPlan(req.body, salesPlan) });
  res.json(leadDetail(id));
});

/** Empty record to fill in by hand for a lead with no readable website */
leadsRouter.post('/:id/record/blank', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  if (!leadRecord(row)) {
    updateLead(id, {
      record_json: JSON.stringify({
        activity: usualKind().id,
        name: row.name,
        description: null,
        address: null,
        city: row.city,
        country: 'FR',
        phones: row.phone ? [row.phone] : [],
        emails: leadEmails(row).slice(0, 5),
        contactName: null,
        siret: null,
        legalName: null,
        instagram: null,
        website: row.website,
        rooms: [],
        openingHours: [],
        studioPhotoUrls: [],
        confidence: 1,
        notes: [],
      }),
    });
  }
  res.json(leadDetail(id));
});

/** Looks for their company: linked if it is certain, otherwise suggestions */
leadsRouter.post('/:id/company/search', async (req, res) => {
  const id = idParam(req);
  const candidates = await findLeadCompany(id);
  res.json({ detail: leadDetail(id), candidates });
});

/** Links a company by its SIRET or SIREN, or rereads its figures */
leadsRouter.put('/:id/company', async (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  saveLeadCompany(id, await companyByNumber(req.body));
  res.json(leadDetail(id));
});

leadsRouter.delete('/:id/company', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  saveLeadCompany(id, null);
  res.json(leadDetail(id));
});

const CallSchema = z
  .object({
    outcome: z.enum(CALL_OUTCOMES),
    note: nullableText(2000).optional(),
    includeInAi: z.boolean().default(true),
    callbackAt: z.string().datetime({ offset: true }).nullable().optional(),
    /** Email to send too */
    emailAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine((call) => call.outcome !== 'call_back' || !!call.callbackAt, {
    message: 'Callback date required',
    path: ['callbackAt'],
  });

const DAY_MS = 24 * 60 * 60 * 1000;

/** No answer: new attempt two days later, or on Monday if that falls on a weekend */
function retryAt(now: Date): string {
  const at = new Date(now.getTime() + 2 * DAY_MS);
  const wait = ({ 6: 2, 0: 1 } as Record<number, number>)[at.getDay()] ?? 0;
  return new Date(at.getTime() + wait * DAY_MS).toISOString();
}

/** Status and next action after a call */
export function afterCall(
  outcome: CallOutcome,
  callbackAt: string | null,
  /** An interested lead keeps their status when they are to be called back */
  current: StatusRole = 'to_call',
  now = new Date(),
): { status?: LeadStatus; nextActionAt?: string | null } {
  switch (outcome) {
    case 'no_answer':
      return {
        status: keepsStatus(current, outcome) ? undefined : outcome,
        nextActionAt: callbackAt ?? retryAt(now),
      };
    case 'call_back':
      return {
        status: keepsStatus(current, outcome) ? undefined : outcome,
        nextActionAt: callbackAt,
      };
    case 'interested':
      // With no callback planned, it is the email that is to be sent
      return { status: 'interested', nextActionAt: callbackAt };
    case 'not_interested':
      return { status: 'not_interested', nextActionAt: null };
    case 'other':
      return callbackAt ? { nextActionAt: callbackAt } : {};
  }
}

leadsRouter.post('/:id/calls', (req, res) => {
  const id = idParam(req);
  const undoId = logCall(id, req.body);
  res.json({ ...leadDetail(id), undoId });
});

/** Logs a call and what follows from it: its stage, the callback, its follow-ups. Returns what is needed to undo it. */
export function logCall(id: number, call: unknown): number {
  const current = roleOf(getLeadRow(id).status);
  const body = parseBody(CallSchema, call);
  // The outcome can be undone from the call session (undoId)
  return withUndo(id, CALL_OUTCOME_LABELS[body.outcome], () => {
    const callId = addCall(id, body.outcome, body.note ?? null, body.includeInAi);
    const next = afterCall(body.outcome, body.callbackAt ?? null, current);
    // The app sets the behavior's automatic status
    updateLead(id, {
      status: next.status ? statusFor(next.status) : undefined,
      next_action_at: next.nextActionAt,
      email_due_at: next.status === 'not_interested' ? null : (body.emailAt ?? undefined),
    });
    if (next.status === 'not_interested') stopOpenSequence(id, 'lead_closed');
    const refused = body.outcome === 'not_interested';
    if (refused)
      emitModuleEvent('lead.refused', id, {
        source: 'call',
        callId,
        eventId: null,
        note: (body.includeInAi && body.note) || null,
      });
    return { callIds: [callId], refused };
  });
}

/** Undoes a logged outcome (call, “do not contact”): everything goes back to how it was */
leadsRouter.post('/:id/undo/:undoId', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  const undoId = Number(req.params.undoId);
  if (!Number.isInteger(undoId) || undoId <= 0) throw new BadRequestError('Invalid action');
  undoAction(id, undoId);
  res.json(leadDetail(id));
});

/** Internal note, eligible for rephrasing if the author left it checked. */
leadsRouter.post('/:id/notes', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  // `at`: a note removed and then put back (“Undo”) keeps its date
  const { text, at, includeInAi } = parseBody(
    z.object({
      text: z.string().trim().min(1).max(5000),
      includeInAi: z.boolean().default(true),
      at: z.string().datetime({ offset: true }).optional(),
    }),
    req.body,
  );
  addEvent(id, 'note', text, at && at < nowIso() ? at : undefined, includeInAi);
  res.json(leadDetail(id));
});

leadsRouter.delete('/:id/notes/:eventId', (req, res) => {
  const id = idParam(req);
  deleteNote(id, parseId(req.params.eventId));
  res.json(leadDetail(id));
});

/** Addresses chosen for a message, among those in their record */
const Recipients = z.array(z.string().max(254)).max(MAX_EMAILS).optional();

const FreeMessage = z.object({
  subject: z.string().trim().max(300),
  body: z.string().trim().min(1).max(20_000),
  to: Recipients,
});

/**
 * Free message sent, outside the four sequence emails: kept in the conversation. The planned email and the reply to
 * handle are done.
 */
function recordMessage(
  id: number,
  { subject, body, recipients }: { subject: string; body: string; recipients: string },
): number {
  const row = getLeadRow(id);
  // The link to what we made for them, kept in what we expect to sell them
  const links = Object.values(toSummary(row).salesPlan?.values ?? {}).filter((value) =>
    safeUrl(value),
  );
  const hasLink = links.some((link) => body.includes(link.trim().replace(/\/$/, '')));
  return transaction(() => {
    const eventId = addEvent(
      id,
      'message_sent',
      `${subject}\n\n${body}`,
      undefined,
      undefined,
      recipients,
    );
    updateLead(id, {
      email_due_at: null,
      reply_at: null,
      awaiting_since: nowIso(),
      ...(hasLink && !row.link_sent_at ? { link_sent_at: nowIso() } : {}),
    });
    if (['interested', 'not_interested'].includes(roleOf(row.status))) markEmailed(row);
    emitModuleEvent('email.sent', id, { kind: 'free', subject });
    return eventId;
  });
}

/** Sent from another mail app: we note it */
leadsRouter.post('/:id/messages', (req, res) => {
  const id = idParam(req);
  const { subject, body, to } = parseBody(FreeMessage, req.body);
  recordMessage(id, { subject, body, recipients: recipientsOf(getLeadRow(id), to) });
  res.json(leadDetail(id));
});

interface DirectMessage {
  mailboxId: number;
  subject: string;
  body: string;
  to?: string[];
  track: boolean;
  /** `Message-ID` of the thread being replied to */
  thread?: string[];
}
/** Sent from here, from a connected mailbox: it stays in the conversation */
export async function sendToLead(id: number, message: DirectMessage): Promise<void> {
  const { subject, body, to } = message;
  const recipients = recipientsOf(getLeadRow(id), to);
  await sendNow(
    {
      ...message,
      leadId: id,
      kind: null,
      to: recipients,
      language: languageOf(body, teamLanguage()),
    },
    () => recordMessage(id, { subject, body, recipients }),
  );
}
leadsRouter.post('/:id/messages/send', async (req, res) => {
  const id = idParam(req);
  const message = parseBody(
    FreeMessage.extend({
      mailboxId: z.number().int().positive(),
      track: z.boolean().default(true),
    }),
    req.body,
  );
  await sendToLead(id, message);
  res.json(leadDetail(id));
});

/** The one from “My business”, otherwise the person writing and their company: “Camille, Atelier Bleu” */
function mailSignature(): string {
  const { signature, company } = businessProfile();
  if (signature) return signature;
  // “Camille · Atelier Bleu”
  const [sender = '', sentAs] = (config.senderName ?? moduleDefaults().senderName ?? '').split(
    ' · ',
  );
  const [firstName] = (currentUser()?.name ?? sender).trim().split(/\s+/);
  return [firstName, company || sentAs?.trim()].filter(Boolean).join(', ');
}

const LanguageBody = z.object({ language: z.enum(['fr', 'en']).nullable().optional() });

/** The AI writes what it is asked, or reworks the given draft; nothing is kept until it is sent */
leadsRouter.post('/:id/messages/write', async (req, res) => {
  const id = idParam(req);
  const { instruction, draft, language } = parseBody(
    LanguageBody.extend({
      instruction: z.string().trim().max(2000).nullable().optional(),
      draft: z
        .object({ subject: z.string().max(300), body: z.string().trim().min(1).max(20_000) })
        .nullable()
        .optional(),
    }),
    req.body,
  );
  const row = getLeadRow(id);
  assertContactable(leadIdentifiers(row));
  const record = leadRecord(row);
  const { name, website, salesPlan } = toSummary(row);
  res.json(
    await writeFreeEmail({
      leadId: id,
      instruction: instruction || null,
      draft: draft ?? null,
      language: language ?? null,
      usualLanguage: textLanguage(record?.country, teamLanguage()),
      name,
      website,
      record,
      notes: row.notes,
      history: leadHistory(id),
      salesPlan,
      products: listProducts(),
      links: usableEmailLinks(id),
      signature: mailSignature(),
    }),
  );
});

/** Record, language and call notes needed for drafting */
function writingContext(id: number, language: 'fr' | 'en' | null | undefined) {
  const row = getLeadRow(id);
  assertContactable(leadIdentifiers(row));
  const record = leadRecord(row);
  if (!record)
    throw new BadRequestError('Fill in or extract the profile before generating the texts.');
  const callNotes = getCalls(id)
    .map((call) => call.note)
    .filter((note): note is string => !!note);
  return { record, language: language ?? textLanguage(record.country, teamLanguage()), callNotes };
}

/** Call script with objections */
leadsRouter.post('/:id/texts/generate', async (req, res) => {
  const id = idParam(req);
  const body = parseBody(LanguageBody, req.body ?? {});
  const context = writingContext(id, body.language);
  const { callScript } = await writeCallScript({ leadId: id, ...context });
  saveGeneratedText(id, 'call_script', {
    subject: null,
    body: callScript,
    language: context.language,
  });
  res.json(leadDetail(id));
});

function kindParam(value: unknown): TextKind {
  const kind = z.enum(TEXT_KINDS).safeParse(value);
  if (!kind.success) throw new BadRequestError('Unknown type of text');
  return kind.data;
}

function emailKindParam(value: unknown): EmailKind {
  const kind = kindParam(value);
  if (!isEmailKind(kind)) throw new BadRequestError('The call script can’t be sent.');
  return kind;
}

/** What the lead knows about us: their journey, then the logged calls */
function leadEmailContext(id: number): EmailContext {
  return emailContextOf({ journey: getLeadRow(id).journey, calls: getCalls(id) });
}

/** Three proposals for a sequence email, in one call */
leadsRouter.post('/:id/texts/:kind/variants', async (req, res) => {
  const id = idParam(req);
  const kind = emailKindParam(req.params.kind);
  const body = parseBody(
    LanguageBody.extend({ instruction: z.string().trim().max(1500).nullable().optional() }),
    req.body ?? {},
  );
  const writing = writingContext(id, body.language);
  const previous = getTexts(id)
    .filter((text) => isEmailKind(text.kind) && text.kind !== kind && text.sentAt)
    .map((text) => ({ kind: text.kind as EmailKind, subject: text.subject }));
  const context = leadEmailContext(id);
  const { variants } = await writeEmailVariants({
    leadId: id,
    kind,
    previous,
    context,
    instruction: body.instruction || null,
    ...writing,
  });
  saveVariants(id, kind, writing.language, variants, context);
  res.json(leadDetail(id));
});

/** The chosen proposal becomes the email to send, editable afterwards */
leadsRouter.post('/:id/texts/:kind/choose', (req, res) => {
  const id = idParam(req);
  const kind = emailKindParam(req.params.kind);
  const { variant } = parseBody(z.object({ variant: z.enum(EMAIL_VARIANTS) }), req.body);
  getLeadRow(id);
  chooseVariant(id, kind, variant);
  res.json(leadDetail(id));
});

leadsRouter.put('/:id/texts/:kind', (req, res) => {
  const id = idParam(req);
  const kind = kindParam(req.params.kind);
  const body = parseBody(
    z.object({
      subject: z.string().max(300).nullable(),
      body: z.string().min(1).max(20_000),
      language: z.enum(['fr', 'en']).nullable().optional(),
    }),
    req.body,
  );
  editText(
    id,
    kind,
    { subject: body.subject, body: body.body },
    isEmailKind(kind) ? leadEmailContext(id) : null,
    body.language ?? teamLanguage(),
  );
  res.json(leadDetail(id));
});

/** No manual sending during an automatic sequence: the lead would receive the same email twice */
function assertNoAutomaticSequence(id: number): void {
  const sequence = openSequence(id);
  if (!sequence) return;
  throw new ConflictError(
    sequence.status === 'pending_approval'
      ? 'Their emails are waiting for your OK: remove them first to write to them yourself.'
      : 'Their emails go out on their own: stop them first to write to them yourself.',
  );
}

/** First message for a lead on the “contact form” journey */
function isContactFormStep(id: number, kind: string): boolean {
  return kind === 'email_after_call' && getLeadRow(id).journey === 'form_first';
}

/** Form page: a “contact” page seen during collection, otherwise the website */
function contactFormUrl(id: number): string | null {
  const read = db()
    .select({ url: pages.url })
    .from(pages)
    .where(eq(pages.lead_id, id))
    .orderBy(asc(pages.id))
    .all();
  const contact = read.find((page) => /contact|joindre|devis|booking|reserv/i.test(page.url));
  return contact?.url ?? getLeadRow(id).website ?? null;
}

leadsRouter.post('/:id/texts/:kind/send', async (req, res) => {
  const id = idParam(req);
  const kind = kindParam(req.params.kind);
  assertNoAutomaticSequence(id);
  const { to, mailboxId, track } = parseBody(
    z.object({
      to: Recipients,
      mailboxId: z.number().int().positive().optional(),
      track: z.boolean().default(true),
    }),
    req.body ?? {},
  );
  const { language, ...email } = await resolvedEmail(id, kind, { to });
  if (mailboxId) {
    // Reread after the wait: automatic sends may have started
    assertNoAutomaticSequence(id);
    await sendNow(
      { leadId: id, mailboxId, kind: kind as EmailKind, ...email, language, track },
      ({ address }) =>
        recordEmailSent(id, kind as EmailKind, email.subject, `from ${address}`, email.to),
    );
    res.json(leadDetail(id));
    return;
  }
  res.json({ ...email, result: await emailSender().send({ leadId: id, ...email }) });
});

/** First message to paste into the website's form: ready text (link included) and the form page */
leadsRouter.post('/:id/texts/:kind/contact-form', async (req, res) => {
  const id = idParam(req);
  const kind = kindParam(req.params.kind);
  assertNoAutomaticSequence(id);
  if (!isContactFormStep(id, kind))
    throw new BadRequestError(
      'Only the first message of the “Contact form” track goes through the website.',
    );
  const { subject, body } = await resolvedEmail(id, kind, { requireRecipient: false });
  res.json({ subject, body, formUrl: contactFormUrl(id) });
});

leadsRouter.post('/:id/texts/:kind/mark-sent', async (req, res) => {
  const id = idParam(req);
  const kind = kindParam(req.params.kind);
  assertNoAutomaticSequence(id);
  const viaForm = isContactFormStep(id, kind);
  const { to } = parseBody(z.object({ to: Recipients }), req.body ?? {});
  const email = await resolvedEmail(id, kind, { requireRecipient: !viaForm, to });
  recordEmailSent(
    id,
    kind as EmailKind,
    email.subject,
    viaForm ? 'through the website’s contact form' : null,
    viaForm ? null : email.to,
  );
  res.json(leadDetail(id));
});

/** Sequence outcome; any reply stops it */
leadsRouter.post('/:id/follow-up/outcome', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const body = parseBody(
    z.object({ outcome: z.enum(FOLLOW_UP_OUTCOMES), note: nullableText(2000).optional() }),
    req.body,
  );
  const eventId = addEvent(id, body.outcome, body.note ?? null);
  // Negative reply → refusal reason (the note, otherwise the start of the reply received by email)
  if (body.outcome === 'reply_negative')
    emitModuleEvent('lead.refused', id, {
      source: 'email_reply',
      callId: null,
      eventId,
      note: body.note || row.reply_excerpt || null,
    });
  const sequence = leadFollowUp(row);
  const next = afterFollowUpOutcome(body.outcome, sequence.stage);
  updateLead(id, {
    ...(next.stop ? { follow_up_stopped_at: nowIso(), follow_up_outcome: body.outcome } : {}),
    status:
      isWonByModule(id) || roleOf(row.status) === 'do_not_contact' || !next.status
        ? undefined
        : statusFor(next.status),
    next_action_at: next.nextActionAt,
    email_due_at: next.status === 'not_interested' ? null : undefined,
    // The reply received by email is handled
    reply_at: null,
  });
  if (next.stop) stopOpenSequence(id, body.outcome === 'no_reply' ? 'manual' : 'replied');
  res.json(leadDetail(id));
});

/** Resumes a sequence stopped by mistake */
leadsRouter.post('/:id/follow-up/resume', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  if (roleOf(row.status) === 'do_not_contact')
    throw new ConflictError(
      'This client doesn’t want to be contacted any more: the follow-ups stay stopped.',
    );
  // After a negative reply, resuming follow-ups puts the lead back into the sequence
  updateLead(id, {
    follow_up_stopped_at: null,
    follow_up_outcome: null,
    // The callback set by the positive reply is no longer relevant
    ...(row.follow_up_outcome === 'reply_positive' ? { next_action_at: null } : {}),
    ...(roleOf(row.status) === 'not_interested' ? { status: statusFor('emailed') } : {}),
  });
  addEvent(id, 'follow_up_resumed');
  res.json(leadDetail(id));
});

leadsRouter.post('/:id/do-not-contact', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const { reason, note, includeInAi } = parseBody(
    z.object({
      reason: nullableText(300).optional(),
      note: nullableText(2000).optional(),
      includeInAi: z.boolean().default(true),
    }),
    req.body ?? {},
  );
  // The call note (call session) goes into the log with the action, to undo both at once
  const undoId = withUndo(row.id, 'Do not contact', () => {
    const callIds = note?.trim() ? [addCall(id, 'other', note, includeInAi)] : [];
    stopOpenSequence(row.id, 'do_not_contact');
    doNotContactLead(id, reason ?? 'Asked by the client');
    return { callIds };
  });
  res.json({ ...leadDetail(id), undoId });
});
