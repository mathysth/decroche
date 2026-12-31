/**
 * Raisons de refus. Seuls trois appels sont payants et vérifient le budget du mois : POST /backfill (une
 * reformulation par refus, en arrière-plan), POST /synthesis et POST /recontact/write. La reformulation d'un nouveau
 * refus part toute seule à l'enregistrement de l'appel (routes/leads.ts).
 */
import type { Request } from 'express';

import {
  createLeadRouter,
  createRouter,
  idParam,
  parseBody,
  requireAdmin,
  STATUS_NOTE_MAX,
  z,
} from '../../../sdk/server.js';

import {
  REFUSAL_PERIODS,
  REFUSAL_QUOTE_MAX,
  REFUSAL_SUMMARY_MAX,
  THEME_DESCRIPTION_MAX,
  THEME_LABEL_MAX,
  THEME_SOLUTION_MAX,
  type RefusalFilters,
} from '../shared/refusals.js';
import {
  addManualRefusal,
  createTheme,
  editRecontact,
  editRefusal,
  editTheme,
  leadRefusals,
  mergeThemes,
  recontactSent,
  refusalsOverview,
  retryRefusal,
  runBackfill,
  runSynthesis,
  writeRecontact,
} from './refusals.js';
import { deleteReason, getReason } from './store.js';

/** Réservé aux administrateurs : vue d'ensemble, raisons, relances */
export const routes = createRouter();
routes.use(requireAdmin);

const Id = z.number().int().positive();

const FiltersSchema = z.object({
  period: z.enum(REFUSAL_PERIODS).default('90d'),
  activity: z.string().max(40).nullable().default(null),
  city: z.string().trim().max(120).nullable().default(null),
  themeId: Id.nullable().default(null),
});

function queryFilters(req: Request): RefusalFilters {
  const q = req.query;
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
  return parseBody(FiltersSchema, {
    period: text(q.period) ?? undefined,
    activity: text(q.activity),
    city: text(q.city),
    themeId: text(q.themeId) ? Number(q.themeId) : null,
  });
}

/** Page « Refus » : thèmes, chiffres, raisons filtrées, synthèse gardée, prospects à recontacter */
routes.get('/', (req, res) => {
  res.json(refusalsOverview(queryFilters(req)));
});

/** Analyse des refus existants : met en file les anciens appels « Pas intéressé » avec une note */
routes.post('/backfill', (_req, res) => {
  const queued = runBackfill();
  res.json({ queued });
});

/** Synthèse de l'IA sur les raisons filtrées (payant) */
routes.post('/synthesis', async (req, res) => {
  const filters = parseBody(FiltersSchema, req.body ?? {});
  await runSynthesis(filters);
  res.json(refusalsOverview(filters));
});

// --- Raisons d'un prospect --------------------------------------------------------------------------------------------

routes.patch('/reasons/:id', (req, res) => {
  const body = parseBody(
    z.object({
      summary: z.string().max(REFUSAL_SUMMARY_MAX).nullable().optional(),
      quote: z.string().max(REFUSAL_QUOTE_MAX).nullable().optional(),
      themeIds: z.array(Id).max(10).optional(),
    }),
    req.body,
  );
  const reason = editRefusal(idParam(req), body);
  res.json(leadRefusals(reason.leadId));
});

/** Relance la reformulation (en arrière-plan) */
routes.post('/reasons/:id/retry', (req, res) => {
  const reason = retryRefusal(idParam(req));
  res.json(leadRefusals(reason.leadId));
});

routes.delete('/reasons/:id', (req, res) => {
  const reason = getReason(idParam(req));
  deleteReason(reason.id);
  res.json(leadRefusals(reason.leadId));
});

// --- Thèmes -----------------------------------------------------------------------------------------------------------

const Label = z.string().trim().min(1, 'Donne un nom à la raison.').max(THEME_LABEL_MAX);
const Description = z.string().max(THEME_DESCRIPTION_MAX);

routes.post('/themes', (req, res) => {
  const body = parseBody(
    z.object({ label: Label, description: Description.default('') }),
    req.body,
  );
  createTheme(body);
  res.status(201).json({ ok: true });
});

routes.patch('/themes/:id', (req, res) => {
  const body = parseBody(
    z.object({
      label: Label.optional(),
      description: Description.optional(),
      /** Thème proposé par l'IA, accepté tel quel */
      accept: z.boolean().optional(),
      solutionAvailable: z.boolean().optional(),
      solutionText: z.string().max(THEME_SOLUTION_MAX).nullable().optional(),
    }),
    req.body,
  );
  editTheme(idParam(req), body);
  res.json({ ok: true });
});

/** Fusionne ce thème dans un autre (ses raisons passent à l'autre) */
routes.post('/themes/:id/merge', (req, res) => {
  const body = parseBody(z.object({ intoId: Id }), req.body);
  mergeThemes(idParam(req), body.intoId);
  res.json({ ok: true });
});

// --- Recontact --------------------------------------------------------------------------------------------------------

/** Rédige (ou réécrit) le message de recontact d'un prospect pour un thème (payant) */
routes.post('/recontact/write', async (req, res) => {
  const body = parseBody(z.object({ reasonId: Id, themeId: Id }), req.body);
  res.json(await writeRecontact(body.reasonId, body.themeId));
});

routes.patch('/recontact/:id', (req, res) => {
  const body = parseBody(
    z.object({
      subject: z.string().trim().min(1, 'Objet vide').max(200),
      body: z.string().trim().min(1, 'Message vide').max(4_000),
    }),
    req.body,
  );
  res.json(editRecontact(idParam(req), body.subject, body.body));
});

/** Marque le message envoyé (à la main) et l'écrit au journal du prospect */
routes.post('/recontact/:id/sent', (req, res) => {
  recontactSent(idParam(req));
  res.json({ ok: true });
});

// --- Sur un client : ouvert au commercial qui le suit -----------------------------------------------------------------

export const leadRoutes = createLeadRouter();

leadRoutes.get('/', (req, res) => {
  res.json(leadRefusals(idParam(req)));
});

leadRoutes.post('/', (req, res) => {
  const id = idParam(req);
  const body = parseBody(
    z.object({ note: z.string().trim().min(1, 'Écris la raison du refus.').max(STATUS_NOTE_MAX) }),
    req.body,
  );
  addManualRefusal(id, body.note);
  res.status(201).json(leadRefusals(id));
});
