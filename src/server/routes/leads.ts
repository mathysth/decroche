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
import { textLanguage } from '../services/writer/language.js';
import { BadRequestError, idParam, parseBody, parseId } from './http.js';
import { usualKind } from '../../shared/trade.js';

export const leadsRouter = Router();
leadsRouter.param('id', leadParamGuard);

/** Boîtes d'où la personne connectée peut lui écrire */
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
 * Tous les numéros du prospect : celui du fichier importé, puis ceux de la fiche , sans doublon une fois normalisés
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
  /** Clé d'un statut */
  status: z.string().max(40).optional(),
  q: z.string().max(200).optional(),
  /** Admin : « Assigné à » un compte (identifiant) ou à personne (`none`) */
  assignedTo: z.union([z.literal('none'), z.coerce.number().int().positive()]).optional(),
});

/** Filtre des listes : un commercial ne voit que ses prospects, quel que soit le filtre demandé */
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
  // Avant l'appel payant : sans compte, on ne pourrait pas garder la recherche
  const owner = userId();
  const scope = salesScope();
  let view: LeadView;
  if (mode === 'filters') {
    const filters = await suggestClientFilters(query, scope);
    if (JSON.stringify(ViewFiltersSchema.parse(filters)) === JSON.stringify(EMPTY_FILTERS))
      throw new BadRequestError('Aucun filtre ne correspond. Essaie la recherche dans les fiches.');
    view = keepAiSearch(owner, { query, mode, matches: [], reviewed: 0, available: 0 }, filters);
  } else view = keepAiSearch(owner, { query, mode, ...(await searchClientRecords(query, scope)) });
  res.json({ view, views: listViews(owner) });
});

/** Attribue des prospects à un compte actif, ou à personne (admin) */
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

/** CSV des prospects affichés, réservé à l'admin comme les autres exports de prospects */
leadsRouter.post('/export', requireAdmin, (req, res) => {
  const { ids } = parseBody(
    z.object({ ids: z.array(z.number().int().positive()).min(1).max(5000) }),
    req.body,
  );
  res.json({ csv: leadsCsv(ids) });
});

leadsRouter.get('/:id', async (req, res) => {
  const id = idParam(req);
  // Un module peut renouveler ce qui expire (un lien d'aperçu…) ; un échec ne bloque pas la fiche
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
  /** Sans fiche, plusieurs numéros peuvent tenir dans ce champ */
  phone: nullableText(160).optional(),
  city: nullableText(120).optional(),
  notes: nullableText(5000).optional(),
  /** Clé d'un statut de l'admin */
  status: z
    .string()
    .max(40)
    .refine((key) => isStatusKey(key), 'Statut inconnu : recharge la page.')
    .optional(),
  /** `status` se coche à côté des autres, au lieu de les remplacer */
  addStatus: z.boolean().optional(),
  /** Décoche un de ses statuts */
  removeStatus: z.string().max(40).optional(),
  /** Son dossier est fermé : on n'attend plus sa réponse */
  stopWaiting: z.literal(true).optional(),
  nextActionAt: z.string().datetime({ offset: true }).nullable().optional(),
  emailDueAt: z.string().datetime({ offset: true }).nullable().optional(),
  /** Il a reçu le lien : se coche à la main quand il est parti autrement que par l'application. Une date : ce jour-là */
  linkSent: z.union([z.boolean(), z.string().datetime({ offset: true })]).optional(),
  /** Étape choisie exprès : elle remplace « Intéressé », et aucun appel n'est noté */
  exact: z.boolean().optional(),
  /** Parcours */
  journey: z.enum(JOURNEYS).optional(),
  /** Raison du refus, avec le passage à « Pas intéressé » */
  statusNote: z
    .object({
      note: z.string().trim().min(1).max(STATUS_NOTE_MAX),
      includeInAi: z.boolean(),
    })
    .optional(),
});

/** Statuts qui sont l'issue d'un appel : y passer à la main compte un appel */
const CALL_RESULT_ROLES: readonly string[] = CALL_OUTCOMES.filter((outcome) => outcome !== 'autre');
/** Délai dans lequel un appel déjà noté couvre le changement de statut (pas de doublon) */
const CALL_DEDUP_MS = 10 * 60_000;

/**
 * Passer un prospect en « Pas de réponse », « Rappeler », « Intéressé » ou « Pas intéressé » depuis le menu de
 * statut, c'est qu'on vient de l'appeler : l'appel est noté pour la page Appels, sauf s'il l'a déjà été juste avant.
 */
function callFromStatus(leadId: number, role: string): number | null {
  if (!CALL_RESULT_ROLES.includes(role)) return null;
  const since = new Date(Date.now() - CALL_DEDUP_MS).toISOString();
  const recent = db()
    .prepare('SELECT 1 FROM call_logs WHERE lead_id = ? AND at >= ? LIMIT 1')
    .get(leadId, since);
  if (recent) return null;
  return addCall(leadId, role as CallOutcome, null);
}

leadsRouter.patch('/:id', (req, res) => {
  const id = idParam(req);
  const undoId = changeLead(id, req.body);
  res.json({ ...leadDetail(id), undoId });
});

/** Corrige un client ou change son étape, avec tout ce que ça entraîne. Rend de quoi annuler un changement d'étape. */
export function changeLead(id: number, changes: unknown): number | undefined {
  const before = getLeadRow(id);
  const previousStatus = before.status;
  const body = parseBody(PatchSchema, changes);
  if (body.website && !normalizeUrl(body.website))
    throw new BadRequestError('Adresse du site invalide');
  if (body.email && !normalizeEmail(body.email))
    throw new BadRequestError('Adresse e-mail invalide');
  const role = body.status ? roleOf(body.status) : null;
  // Un prospect intéressé qu'on doit rappeler reste intéressé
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
      // Un refus lève ce qui était prévu, sauf si on redonne une date dans le même geste
      next_action_at:
        body.nextActionAt ??
        (kept && role === 'pas_de_reponse'
          ? retryAt(new Date())
          : closes
            ? null
            : body.nextActionAt),
      email_due_at: body.emailDueAt ?? (closes ? null : body.emailDueAt),
      link_sent_at:
        body.linkSent === true ? nowIso() : body.linkSent === false ? null : body.linkSent,
      journey: body.journey,
      awaiting_since: body.stopWaiting ? null : undefined,
    });
    // Prospect clos à la main : la séquence automatique s'arrête. Selon le comportement du statut
    if (closes)
      stopOpenSequence(id, role === 'ne_plus_contacter' ? 'do_not_contact' : 'lead_closed');
    const callId =
      role && !body.exact && role !== roleOf(previousStatus) ? callFromStatus(id, role) : null;
    const refusal = role === 'pas_interesse';
    const note: StatusNote | null =
      body.status && body.status !== previousStatus && body.statusNote
        ? { ...body.statusNote, label: statusLabel(body.status), refusal }
        : null;
    const eventId = note
      ? addEvent(id, 'status_note', JSON.stringify(note), undefined, note.includeInAi)
      : null;
    const refused = refusal && (!!note || roleOf(previousStatus) !== 'pas_interesse');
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
  // Un changement d'étape s'annule comme un appel noté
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

/** Tags du prospect : remplace la liste entière */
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

/** Retire un numéro, de l'import comme de la fiche : gardé d'un côté, il reviendrait dans la liste */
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

/** Ses adresses e-mail : en ajoute une, en retire une, ou choisit celle à qui on écrit */
const EmailText = z.string().trim().min(1).max(254);
const EmailChangeBody = z.union([
  z.object({ add: EmailText }).strict(),
  z.object({ remove: EmailText }).strict(),
  z.object({ main: EmailText }).strict(),
]);
function parseEmailChange(raw: unknown): EmailChange {
  const [[kind, text]] = Object.entries(parseBody(EmailChangeBody, raw)) as [[string, string]];
  const email = normalizeEmail(text);
  if (!email) throw new BadRequestError('Adresse e-mail invalide');
  return { [kind]: email } as EmailChange;
}
leadsRouter.patch('/:id/emails', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const change = parseEmailChange(req.body);
  const known = leadEmails(row);
  if ('add' in change) {
    if (known.includes(change.add))
      throw new BadRequestError('Cette adresse est déjà sur la fiche.');
    if (known.length >= MAX_EMAILS) throw new BadRequestError(`${MAX_EMAILS} adresses au plus.`);
  }
  changeLeadEmails(row, change);
  res.json(leadDetail(id));
});

/** À qui est ce numéro ou cette adresse : « Anne », « Justine ». Vide : on efface le nom. */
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

/** Autres sites du prospect : ajoute ou retire un lien */
leadsRouter.patch('/:id/websites', (req, res) => {
  const id = idParam(req);
  const { website, otherWebsites } = toSummary(getLeadRow(id));
  const change = parseWebsiteChange(req.body);
  updateLead(id, { other_websites: changedWebsites(website, otherWebsites, change) });
  res.json(leadDetail(id));
});

/** Ce qu'on compte lui vendre */
leadsRouter.put('/:id/sales-plan', (req, res) => {
  const id = idParam(req);
  const { salesPlan } = toSummary(getLeadRow(id));
  updateLead(id, { sales_plan: parseSalesPlan(req.body, salesPlan) });
  res.json(leadDetail(id));
});

/** Fiche vide pour remplir à la main un prospect sans site lisible */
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

/** Cherche son entreprise : reliée si elle est certaine, sinon des propositions */
leadsRouter.post('/:id/company/search', async (req, res) => {
  const id = idParam(req);
  const candidates = await findLeadCompany(id);
  res.json({ detail: leadDetail(id), candidates });
});

/** Relie une entreprise par son SIRET ou SIREN, ou relit ses chiffres */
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
    /** E-mail à envoyer aussi */
    emailAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine((call) => call.outcome !== 'rappeler' || !!call.callbackAt, {
    message: 'Date de rappel obligatoire',
    path: ['callbackAt'],
  });

const DAY_MS = 24 * 60 * 60 * 1000;

/** Pas de réponse : nouvel essai deux jours plus tard, ou le lundi si ça tombe un week-end */
function retryAt(now: Date): string {
  const at = new Date(now.getTime() + 2 * DAY_MS);
  const wait = ({ 6: 2, 0: 1 } as Record<number, number>)[at.getDay()] ?? 0;
  return new Date(at.getTime() + wait * DAY_MS).toISOString();
}

/** Statut et prochaine action après un appel */
export function afterCall(
  outcome: CallOutcome,
  callbackAt: string | null,
  /** Un prospect intéressé garde son statut quand il est à rappeler */
  current: StatusRole = 'a_appeler',
  now = new Date(),
): { status?: LeadStatus; nextActionAt?: string | null } {
  switch (outcome) {
    case 'pas_de_reponse':
      return {
        status: keepsStatus(current, outcome) ? undefined : outcome,
        nextActionAt: callbackAt ?? retryAt(now),
      };
    case 'rappeler':
      return {
        status: keepsStatus(current, outcome) ? undefined : outcome,
        nextActionAt: callbackAt,
      };
    case 'interesse':
      // Sans rappel prévu, c'est l'e-mail qui est à envoyer
      return { status: 'interesse', nextActionAt: callbackAt };
    case 'pas_interesse':
      return { status: 'pas_interesse', nextActionAt: null };
    case 'autre':
      return callbackAt ? { nextActionAt: callbackAt } : {};
  }
}

leadsRouter.post('/:id/calls', (req, res) => {
  const id = idParam(req);
  const undoId = logCall(id, req.body);
  res.json({ ...leadDetail(id), undoId });
});

/** Note un appel et ce qui en découle : son étape, le rappel, ses relances. Rend de quoi l'annuler. */
export function logCall(id: number, call: unknown): number {
  const current = roleOf(getLeadRow(id).status);
  const body = parseBody(CallSchema, call);
  // L'issue peut être annulée depuis la session d'appels (undoId)
  return withUndo(id, CALL_OUTCOME_LABELS[body.outcome], () => {
    const callId = addCall(id, body.outcome, body.note ?? null, body.includeInAi);
    const next = afterCall(body.outcome, body.callbackAt ?? null, current);
    // L'appli pose le statut automatique du comportement
    updateLead(id, {
      status: next.status ? statusFor(next.status) : undefined,
      next_action_at: next.nextActionAt,
      email_due_at: next.status === 'pas_interesse' ? null : (body.emailAt ?? undefined),
    });
    if (next.status === 'pas_interesse') stopOpenSequence(id, 'lead_closed');
    const refused = body.outcome === 'pas_interesse';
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

/** Annule une issue notée (appel, « ne plus contacter ») : tout redevient comme avant */
leadsRouter.post('/:id/undo/:undoId', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  const undoId = Number(req.params.undoId);
  if (!Number.isInteger(undoId) || undoId <= 0) throw new BadRequestError('Action invalide');
  undoAction(id, undoId);
  res.json(leadDetail(id));
});

/** Note interne, éligible à la reformulation si l’auteur l’a laissée cochée. */
leadsRouter.post('/:id/notes', (req, res) => {
  const id = idParam(req);
  getLeadRow(id);
  // `at` : une note retirée puis remise (« Annuler ») garde sa date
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

/** Adresses choisies pour un message, parmi celles de sa fiche */
const Recipients = z.array(z.string().max(254)).max(MAX_EMAILS).optional();

const FreeMessage = z.object({
  subject: z.string().trim().max(300),
  body: z.string().trim().min(1).max(20_000),
  to: Recipients,
});

/**
 * Message libre parti, hors des quatre e-mails de la séquence : gardé dans la conversation. L'e-mail prévu et la
 * réponse à traiter sont faits.
 */
function recordMessage(
  id: number,
  { subject, body, recipients }: { subject: string; body: string; recipients: string },
): number {
  const row = getLeadRow(id);
  // Le lien de ce qu'on a fait pour lui, gardé dans ce qu'on compte lui vendre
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
    if (['interesse', 'pas_interesse'].includes(roleOf(row.status))) markEmailed(row);
    emitModuleEvent('email.sent', id, { kind: 'free', subject });
    return eventId;
  });
}

/** Parti d'une autre messagerie : on le note */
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
  /** `Message-ID` du fil auquel on répond */
  thread?: string[];
}
/** Envoyé d'ici, depuis une boîte connectée : il reste dans la conversation */
export async function sendToLead(id: number, message: DirectMessage): Promise<void> {
  const { subject, body, to } = message;
  const recipients = recipientsOf(getLeadRow(id), to);
  await sendNow(
    { ...message, leadId: id, kind: null, to: recipients, language: languageOf(body) },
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

/** Celle de « Mon activité », sinon la personne qui écrit et son entreprise : « Camille, Atelier Bleu » */
function mailSignature(): string {
  const { signature, company } = businessProfile();
  if (signature) return signature;
  // « Camille · Atelier Bleu »
  const [sender = '', sentAs] = (config.senderName ?? moduleDefaults().senderName ?? '').split(
    ' · ',
  );
  const [firstName] = (currentUser()?.name ?? sender).trim().split(/\s+/);
  return [firstName, company || sentAs?.trim()].filter(Boolean).join(', ');
}

const LanguageBody = z.object({ language: z.enum(['fr', 'en']).nullable().optional() });

/** L'IA écrit ce qu'on lui demande, ou reprend le brouillon donné ; rien n'est gardé tant que ce n'est pas envoyé */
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
      usualLanguage: textLanguage(record?.country),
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

/** Fiche, langue et notes d'appels nécessaires à la rédaction */
function writingContext(id: number, language: 'fr' | 'en' | null | undefined) {
  const row = getLeadRow(id);
  assertContactable(leadIdentifiers(row));
  const record = leadRecord(row);
  if (!record)
    throw new BadRequestError('Remplis ou extrais la fiche avant de générer les textes.');
  const callNotes = getCalls(id)
    .map((call) => call.note)
    .filter((note): note is string => !!note);
  return { record, language: language ?? textLanguage(record.country), callNotes };
}

/** Script d'appel avec objections */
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
  if (!kind.success) throw new BadRequestError('Type de texte inconnu');
  return kind.data;
}

function emailKindParam(value: unknown): EmailKind {
  const kind = kindParam(value);
  if (!isEmailKind(kind)) throw new BadRequestError("Le script d'appel ne s'envoie pas.");
  return kind;
}

/** Ce que le prospect sait de nous : son parcours, puis les appels notés */
function leadEmailContext(id: number): EmailContext {
  return emailContextOf({ journey: getLeadRow(id).journey, calls: getCalls(id) });
}

/** Trois propositions d'un e-mail de la séquence, en un appel */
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

/** La proposition choisie devient l'e-mail à envoyer, modifiable ensuite */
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
    body.language ?? undefined,
  );
  res.json(leadDetail(id));
});

/** Pas d'envoi à la main pendant une séquence automatique : le prospect recevrait deux fois le même e-mail */
function assertNoAutomaticSequence(id: number): void {
  const sequence = openSequence(id);
  if (!sequence) return;
  throw new ConflictError(
    sequence.status === 'pending_approval'
      ? 'Ses e-mails attendent ton accord : retire-les d’abord pour lui écrire à la main.'
      : 'Ses e-mails partent tout seuls : arrête d’abord les envois pour lui écrire à la main.',
  );
}

/** Premier message d'un prospect en parcours « formulaire de contact » */
function isContactFormStep(id: number, kind: string): boolean {
  return kind === 'email_after_call' && getLeadRow(id).journey === 'form_first';
}

/** Page du formulaire : une page « contact » vue à la collecte, sinon le site */
function contactFormUrl(id: number): string | null {
  const pages = db().prepare('SELECT url FROM pages WHERE lead_id = ? ORDER BY id').all(id) as {
    url: string;
  }[];
  const contact = pages.find((page) => /contact|joindre|devis|booking|reserv/i.test(page.url));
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
    // Relu après l'attente : les envois automatiques ont pu démarrer
    assertNoAutomaticSequence(id);
    await sendNow(
      { leadId: id, mailboxId, kind: kind as EmailKind, ...email, language, track },
      ({ address }) =>
        recordEmailSent(id, kind as EmailKind, email.subject, `depuis ${address}`, email.to),
    );
    res.json(leadDetail(id));
    return;
  }
  res.json({ ...email, result: await emailSender().send({ leadId: id, ...email }) });
});

/** Premier message à coller dans le formulaire du site : texte prêt (lien inclus) et page du formulaire */
leadsRouter.post('/:id/texts/:kind/contact-form', async (req, res) => {
  const id = idParam(req);
  const kind = kindParam(req.params.kind);
  assertNoAutomaticSequence(id);
  if (!isContactFormStep(id, kind))
    throw new BadRequestError(
      'Seul le premier message du parcours « Formulaire de contact » passe par le site.',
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
    viaForm ? 'via le formulaire de contact du site' : null,
    viaForm ? null : email.to,
  );
  res.json(leadDetail(id));
});

/** Issue de la séquence ; toute réponse l'arrête */
leadsRouter.post('/:id/follow-up/outcome', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  const body = parseBody(
    z.object({ outcome: z.enum(FOLLOW_UP_OUTCOMES), note: nullableText(2000).optional() }),
    req.body,
  );
  const eventId = addEvent(id, body.outcome, body.note ?? null);
  // Réponse négative → raison du refus (la note, sinon le début de la réponse reçue par e-mail)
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
      isWonByModule(id) || roleOf(row.status) === 'ne_plus_contacter' || !next.status
        ? undefined
        : statusFor(next.status),
    next_action_at: next.nextActionAt,
    email_due_at: next.status === 'pas_interesse' ? null : undefined,
    // La réponse reçue par e-mail est traitée
    reply_at: null,
  });
  if (next.stop) stopOpenSequence(id, body.outcome === 'no_reply' ? 'manual' : 'replied');
  res.json(leadDetail(id));
});

/** Reprend une séquence arrêtée par erreur */
leadsRouter.post('/:id/follow-up/resume', (req, res) => {
  const id = idParam(req);
  const row = getLeadRow(id);
  if (roleOf(row.status) === 'ne_plus_contacter')
    throw new ConflictError(
      'Ce client ne veut plus être contacté : les relances restent arrêtées.',
    );
  // Après une réponse négative, reprendre les relances remet le prospect dans la séquence
  updateLead(id, {
    follow_up_stopped_at: null,
    follow_up_outcome: null,
    // Le rappel posé par la réponse positive n'a plus lieu d'être
    ...(row.follow_up_outcome === 'reply_positive' ? { next_action_at: null } : {}),
    ...(roleOf(row.status) === 'pas_interesse' ? { status: statusFor('lien_envoye') } : {}),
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
  // La note de l'appel (session d'appels) va au journal avec l'action, pour l'annuler d'un coup
  const undoId = withUndo(row.id, 'Ne plus contacter', () => {
    const callIds = note?.trim() ? [addCall(id, 'autre', note, includeInAi)] : [];
    stopOpenSequence(row.id, 'do_not_contact');
    doNotContactLead(id, reason ?? 'Demande du client');
    return { callIds };
  });
  res.json({ ...leadDetail(id), undoId });
});
