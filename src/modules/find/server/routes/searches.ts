/**
 * API de la recherche de prospects, décrite dans le README (« API de la recherche »).
 */
import { z } from 'zod';

import {
  BadRequestError,
  ForbiddenError,
  JOURNEYS,
  NotFoundError,
  SearchCapSchema,
  assertLeadAccess,
  changeWebsites,
  changedWebsites,
  createRouter,
  currentSettings,
  formatMoney,
  getLeadRow,
  idParam,
  parseBody,
  parseId,
  parseSalesPlan,
  parseWebsiteChange,
  providerAvailability,
  requireAdmin,
  salesScope,
  toSummary,
  transaction,
  updateLead,
} from '../../../../sdk/server.js';

import { getItems, getSearchRow, listSearches, updateItem, updateSearch } from '../db/searches.js';
import { MAX_PROMPT, MIN_PROMPT } from '../../shared/request.js';
import {
  acceptItems,
  copySearchPlan,
  editPlan,
  improveRequest,
  launchSearch,
  planSearch,
  recheckItems,
  refreshSearchRules,
  reverifyItems,
  removeSearch,
  replaySearch,
  requestStop,
  searchDetail,
  setItemContact,
  setItemsStatus,
  setSearchCap,
} from '../search/index.js';
import { discoveryBenchmark } from '../search/benchmark.js';
import { MAX_TARGET, MIN_TARGET } from '../search/logic.js';
import { SEARCH_MODEL_MODES } from '../../shared/search-models.js';
import { REJECT_REASON_CODES } from '../../shared/types.js';
import { assertItemsAccess, searchParamGuard } from '../search/access.js';

export const searchesRouter = createRouter();
searchesRouter.param('id', searchParamGuard);

const Target = z.number().int().min(MIN_TARGET).max(MAX_TARGET);

const Prompt = z.string().trim().min(MIN_PROMPT).max(MAX_PROMPT);

const PlanSchema = z.object({
  entityType: z.string().regex(/^[a-zA-Z][\w-]{0,39}$/),
  geography: z.string().max(200),
  countries: z.array(z.string().max(5)).max(10),
  criteria: z.array(z.string().max(300)).min(1).max(12),
  enrichments: z
    .array(
      z.object({
        key: z.string().max(60),
        label: z.string().min(1).max(80),
        description: z.string().max(400),
      }),
    )
    .max(12),
  searchQueries: z.array(z.string().max(300)).max(20),
  terms: z
    .object({
      words: z.array(z.string().max(60)).max(20),
      osm: z.array(z.string().max(160)).max(20),
      naf: z.array(z.string().max(10)).max(20),
      overture: z.array(z.string().max(80)).max(20),
    })
    .optional(),
});

const Ids = z.object({ ids: z.array(z.number().int().positive()).min(1).max(500) });

/** Un commercial ne voit que ses recherches, l'admin toutes */
searchesRouter.get('/searches', (_req, res) => {
  res.json(listSearches(salesScope()));
});

searchesRouter.post('/plan', async (req, res) => {
  const body = parseBody(
    z.object({
      prompt: Prompt,
      targetCount: Target.default(25),
      /** Réglages par tâche, ou Claude / OpenAI pour cette recherche seulement */
      models: z
        .enum(SEARCH_MODEL_MODES, { message: 'Modèles : choix inconnu' })
        .default('settings'),
    }),
    req.body,
  );
  if (body.models === 'openai' && !providerAvailability().openai)
    throw new BadRequestError('OpenAI n’est pas branché : ajoute d’abord ta clé.');
  const id = await planSearch(body.prompt, body.targetCount, body.models);
  res.status(201).json(searchDetail(id));
});

/** Remet la demande au propre avant le plan ; aucune recherche n'est créée */
searchesRouter.post('/improve', async (req, res) => {
  const { prompt } = parseBody(z.object({ prompt: Prompt }), req.body);
  res.json(await improveRequest(prompt));
});

/** Comparaison Claude / OpenAI des recherches terminées ou arrêtées, lecture seule */
searchesRouter.get('/benchmark', requireAdmin, (_req, res) => {
  res.json(discoveryBenchmark());
});

/**
 * Rejoue la recherche avec l'autre fournisseur : nouvelle recherche à lancer, même demande, objectif, plafond,
 * sources et plan, sans rappeler le planificateur. Rien n'est dépensé avant le lancement.
 */
searchesRouter.post('/searches/:id/replay', (req, res) => {
  const id = replaySearch(idParam(req));
  res.status(201).json(searchDetail(id));
});

searchesRouter.post('/searches/:id/copy-plan', (req, res) => {
  const id = copySearchPlan(idParam(req));
  res.status(201).json(searchDetail(id));
});

searchesRouter.get('/searches/:id', (req, res) => {
  res.json(searchDetail(idParam(req)));
});

searchesRouter.patch('/searches/:id', (req, res) => {
  const id = idParam(req);
  const body = parseBody(z.object({ plan: PlanSchema, targetCount: Target }), req.body);
  editPlan(id, body.plan, body.targetCount);
  res.json(searchDetail(id));
});

searchesRouter.put('/searches/:id/title', (req, res) => {
  const id = idParam(req);
  const { title } = parseBody(z.object({ title: z.string().trim().max(120) }), req.body);
  getSearchRow(id);
  updateSearch(id, { title: title || null });
  res.json(searchDetail(id));
});

/** Plafond propre à la recherche, en dollars ; null = plafond par défaut. Accepté même pendant la recherche */
searchesRouter.put('/searches/:id/cap', (req, res) => {
  const id = idParam(req);
  const body = parseBody(z.object({ maxUsd: SearchCapSchema.nullable() }), req.body);
  // Sinon le plafond des réglages, réservé à l'admin, ne limiterait personne
  const settings = currentSettings();
  const max = settings.discoveryMaxUsdPerSearch;
  if (salesScope() !== null && body.maxUsd !== null && body.maxUsd > max)
    throw new ForbiddenError(
      `Au-dessus de ${formatMoney(max, settings)}, demande à un administrateur de relever le plafond.`,
    );
  setSearchCap(id, body.maxUsd);
  res.json(searchDetail(id));
});

/** Parcours donné aux prospects gardés de cette recherche */
searchesRouter.put('/searches/:id/journey', (req, res) => {
  const id = idParam(req);
  const body = parseBody(z.object({ journey: z.enum(JOURNEYS) }), req.body);
  getSearchRow(id);
  updateSearch(id, { journey: body.journey });
  res.json(searchDetail(id));
});

searchesRouter.post('/searches/:id/run', (req, res) => {
  const id = idParam(req);
  launchSearch(id, null);
  res.json(searchDetail(id));
});

searchesRouter.post('/searches/:id/more', (req, res) => {
  const id = idParam(req);
  const body = parseBody(z.object({ count: Target.default(10) }), req.body);
  launchSearch(id, body.count);
  res.json(searchDetail(id));
});

searchesRouter.post('/searches/:id/stop', (req, res) => {
  const id = idParam(req);
  requestStop(id);
  res.json(searchDetail(id));
});

searchesRouter.delete('/searches/:id', (req, res) => {
  removeSearch(idParam(req));
  res.status(204).end();
});

/** Revérifie par Claude les candidats choisis, ou tous ceux en erreur sans liste : payant, sans nouvelle recherche */
searchesRouter.post('/searches/:id/reverify', (req, res) => {
  const id = idParam(req);
  const body = parseBody(
    z.object({ ids: z.array(z.number().int().positive()).min(1).max(500).optional() }),
    req.body ?? {},
  );
  const count = reverifyItems(id, body.ids ?? null);
  res.json({ count, search: searchDetail(id) });
});

/** Ajoute ou retire un autre site ; déjà gardé, son prospect suit */
searchesRouter.patch('/items/:itemId/websites', (req, res) => {
  const itemId = parseId(req.params.itemId);
  const change = parseWebsiteChange(req.body);
  assertItemsAccess([itemId]);
  const [item] = getItems([itemId]);
  if (!item) throw new NotFoundError('Candidat introuvable');
  if (item.leadId) assertLeadAccess(item.leadId);
  const other_websites = changedWebsites(item.website, item.otherWebsites, change);
  transaction(() => {
    updateItem(itemId, { other_websites });
    if (!item.leadId) return;
    const lead = toSummary(getLeadRow(item.leadId));
    updateLead(item.leadId, {
      other_websites: JSON.stringify(changeWebsites(lead.website, lead.otherWebsites, change)),
    });
  });
  res.json(getItems([itemId])[0]);
});

/** Ce qu'on compte lui vendre ; déjà gardé, son prospect suit */
searchesRouter.put('/items/:itemId/sales-plan', (req, res) => {
  const itemId = parseId(req.params.itemId);
  assertItemsAccess([itemId]);
  const [item] = getItems([itemId]);
  if (!item) throw new NotFoundError('Candidat introuvable');
  if (item.leadId) assertLeadAccess(item.leadId);
  transaction(() => {
    updateItem(itemId, { sales_plan: parseSalesPlan(req.body, item.salesPlan) });
    if (!item.leadId) return;
    const { salesPlan } = toSummary(getLeadRow(item.leadId));
    updateLead(item.leadId, { sales_plan: parseSalesPlan(req.body, salesPlan) });
  });
  res.json(getItems([itemId])[0]);
});

/** Téléphone ou e-mail trouvé à la main */
searchesRouter.post('/items/:itemId/contact', async (req, res) => {
  const itemId = parseId(req.params.itemId);
  const Contact = z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform((value) => value || null);
  const body = parseBody(
    z
      .object({ phone: Contact, email: Contact })
      .refine((value) => value.phone || value.email, 'Donne un téléphone ou un e-mail.'),
    req.body,
  );
  assertItemsAccess([itemId]);
  await setItemContact(itemId, body);
  res.json(getItems([itemId])[0]);
});

searchesRouter.post('/items/accept', (req, res) => {
  const { ids } = parseBody(Ids, req.body);
  assertItemsAccess(ids);
  res.json(acceptItems(ids));
});

/** Raison de l'écart (code des raisons rapides et note libre) ; code null = « Passer », écarté sans raison */
const RejectReasonSchema = z.object({
  code: z.enum(REJECT_REASON_CODES, { message: 'Raison inconnue' }).nullable(),
  note: z
    .string()
    .trim()
    .max(500, 'Note : 500 caractères au plus')
    .nullable()
    .transform((value) => value || null),
});

searchesRouter.post('/items/status', (req, res) => {
  const body = parseBody(
    Ids.extend({ status: z.enum(['rejected', 'pending']), reason: RejectReasonSchema.optional() }),
    req.body,
  );
  assertItemsAccess(body.ids);
  res.json({ changed: setItemsStatus(body.ids, body.status, body.reason) });
});

/** Remplace les consignes apprises figées sur la recherche par les consignes actives ; gratuit */
searchesRouter.post('/searches/:id/rules/refresh', (req, res) => {
  const id = idParam(req);
  refreshSearchRules(id);
  res.json(searchDetail(id));
});

/** Relance les contrôles automatiques (site, registre, téléphone, e-mail) : gratuit, sans appel à Claude */
searchesRouter.post('/items/recheck', async (req, res) => {
  const body = parseBody(
    z.object({ ids: z.array(z.number().int().positive()).min(1).max(100) }),
    req.body,
  );
  assertItemsAccess(body.ids);
  res.json({ checked: await recheckItems(body.ids) });
});
