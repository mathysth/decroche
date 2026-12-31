/**
 * Concurrents : tous les comptes lisent, créent et complètent les fiches ; seul l'admin en supprime. Les clients
 * d'un concurrent sont des prospects (`lead_competitors`) ; un commercial ne voit que les siens.
 */

import {
  assertLeadAccess,
  createLeadRouter,
  createRouter,
  idParam,
  leadDetail,
  z,
  BadRequestError,
  companyByNumber,
  importRows,
  normalizeUrl,
  NotFoundError,
  parseBody,
  parseId,
  requireAdmin,
  salesScope,
  service,
  transaction,
} from '../../../sdk/server.js';

import { COMPETITOR_TEXT_FIELDS, PRICE_UNITS } from '../shared/competitors.js';
import {
  addPrice,
  assertItem,
  itemCompetitorIds,
  leadCompetitors,
  competitorDetail,
  createCompetitor,
  deleteCompetitor,
  deletePrice,
  getCompetitorRow,
  listCompetitors,
  changeCompetitors,
  saveCompany,
  updateCompetitor,
} from './store.js';
import { analyzeCompetitor, readCompetitorPrices } from './analyze.js';
import { findCompetitorCompany } from './company.js';

export const routes = createRouter();

const Name = z.string().trim().min(1, 'Donne un nom au concurrent.').max(80);
const Website = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (!value) return null;
    const url = normalizeUrl(value);
    if (!url) {
      ctx.addIssue({ code: 'custom', message: 'Adresse du site invalide' });
      return z.NEVER;
    }
    return url;
  });
const Kind = z.string().max(40).nullable().optional();
const LongText = z.string().max(10_000).nullable().optional();
/** Concurrents à ajouter à un prospect ou un candidat, et à lui retirer */
const CompetitorChangeBody = z.object({
  add: z.array(z.number().int().positive()).max(50).optional(),
  remove: z.array(z.number().int().positive()).max(50).optional(),
});
const PriceBody = z.object({
  amount: z.number().nonnegative().max(1_000_000),
  unit: z.enum(PRICE_UNITS),
  plan: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  observedAt: z.string().datetime().nullable().optional(),
});

/** Sans « Trouver », il n'y a pas de fiche trouvée */
function assertCandidate(itemId: number): void {
  const assertItems = service('find.assert_items');
  if (!assertItems) throw new NotFoundError('Candidat introuvable');
  assertItems([itemId]);
}

/** Concurrents d'une fiche trouvée, avant qu'elle devienne un client */
routes.get('/candidates/:itemId', (req, res) => {
  const itemId = parseId(req.params.itemId);
  assertCandidate(itemId);
  res.json(itemCompetitorIds(itemId));
});

/** Notés sur la fiche trouvée, et sur le client si elle est déjà gardée */
routes.patch('/candidates/:itemId', (req, res) => {
  const itemId = parseId(req.params.itemId);
  assertCandidate(itemId);
  const leadId = assertItem(itemId).leadId;
  if (leadId) assertLeadAccess(leadId);
  const change = parseBody(CompetitorChangeBody, req.body);
  transaction(() => {
    changeCompetitors('item', itemId, change);
    if (leadId) changeCompetitors('lead', leadId, change);
  });
  res.json(itemCompetitorIds(itemId));
});

const detail = (id: number) => competitorDetail(id, salesScope());

routes.get('/', (_req, res) => {
  res.json(listCompetitors(salesScope()));
});

routes.post('/', (req, res) => {
  const body = parseBody(z.object({ name: Name, website: Website, kind: Kind }), req.body);
  const id = createCompetitor({ name: body.name, website: body.website, kind: body.kind ?? null });
  if (body.website) analyzeCompetitor(id, 'fill');
  res.json(detail(id));
});

routes.get('/:id', (req, res) => {
  res.json(detail(parseId(req.params.id)));
});

routes.patch('/:id', (req, res) => {
  const id = parseId(req.params.id);
  const body = parseBody(
    z.object({
      name: Name.optional(),
      website: Website,
      kind: Kind,
      ...Object.fromEntries(COMPETITOR_TEXT_FIELDS.map((field) => [field, LongText])),
    }),
    req.body,
  ) as Parameters<typeof updateCompetitor>[1];
  // Website optionnel : absent du corps, il ne change pas
  if (!('website' in (req.body as object))) delete (body as { website?: unknown }).website;
  const previousSite = getCompetitorRow(id).website;
  updateCompetitor(id, body);
  const site = getCompetitorRow(id).website;
  if (site && site !== previousSite) analyzeCompetitor(id, 'fill');
  res.json(detail(id));
});

/**
 * L'IA relit le site : ses pages publiques (accueil, tarifs, fonctionnalités) remplacent l'offre, les forces,
 * les faiblesses et l'argumentaire ; les notes ne changent pas. La lecture continue en arrière-plan.
 */
routes.post('/:id/analyze', (req, res) => {
  const id = parseId(req.params.id);
  if (!getCompetitorRow(id).website) throw new BadRequestError('Renseigne d’abord le site.');
  analyzeCompetitor(id, 'replace');
  res.json(detail(id));
});

routes.delete('/:id', requireAdmin, (req, res) => {
  deleteCompetitor(parseId(req.params.id));
  res.json({ ok: true });
});

/** Relève les prix affichés sur son site, sans toucher au reste de la fiche. Continue en arrière-plan. */
routes.post('/:id/prices/read', (req, res) => {
  const id = parseId(req.params.id);
  if (!getCompetitorRow(id).website) throw new BadRequestError('Renseigne d’abord le site.');
  readCompetitorPrices(id);
  res.json(detail(id));
});

/** Cherche son entreprise : reliée si son site la donne sans doute possible, sinon des propositions */
routes.post('/:id/company/search', async (req, res) => {
  const id = parseId(req.params.id);
  const candidates = await findCompetitorCompany(id);
  res.json({ detail: detail(id), candidates });
});

/** Relie une entreprise par son SIRET ou SIREN, ou relit ses chiffres */
routes.put('/:id/company', async (req, res) => {
  const id = parseId(req.params.id);
  getCompetitorRow(id);
  const company = await companyByNumber(req.body);
  saveCompany(id, company);
  res.json(detail(id));
});

routes.delete('/:id/company', (req, res) => {
  const id = parseId(req.params.id);
  getCompetitorRow(id);
  saveCompany(id, null);
  res.json(detail(id));
});

/** Prix relevé sans prospect (par exemple sur une page publique) */
routes.post('/:id/prices', (req, res) => {
  const id = parseId(req.params.id);
  const body = parseBody(PriceBody, req.body);
  addPrice(id, {
    amount: body.amount,
    unit: body.unit,
    plan: body.plan || null,
    note: body.note || null,
    leadId: null,
    observedAt: body.observedAt ?? null,
  });
  res.json(detail(id));
});

routes.delete('/:id/prices/:priceId', (req, res) => {
  const id = parseId(req.params.id);
  deletePrice(id, parseId(req.params.priceId), salesScope());
  res.json(detail(id));
});

/**
 * Ajoute un client du concurrent comme prospect : son nom, sa ville et son propre site (lu ensuite comme tout prospect).
 * La page du client chez le concurrent est seulement gardée en note : elle n'est pas lue. Un prospect
 * déjà connu est rattaché au concurrent.
 */
routes.post('/:id/clients', (req, res) => {
  const id = parseId(req.params.id);
  const body = parseBody(
    z.object({
      name: z.string().trim().min(1, 'Donne le nom du client.').max(200),
      city: z.string().trim().max(200).nullable().optional(),
      website: z.string().trim().max(500).nullable().optional(),
      phone: z.string().trim().max(60).nullable().optional(),
      listingUrl: z.string().trim().max(500).nullable().optional(),
    }),
    req.body,
  );
  const detailNow = detail(id);
  let leadId: number | null = null;
  transaction(() => {
    const report = importRows(
      [
        {
          name: body.name,
          city: body.city || null,
          website: body.website || null,
          phone: body.phone || null,
          email: null,
          notes: body.listingUrl ? `Fiche chez ${detailNow.name} : ${body.listingUrl}` : null,
        },
      ],
      `concurrent:${detailNow.name}`,
      true,
    );
    const problem = report.blocked[0] ?? report.invalid[0];
    if (problem) throw new BadRequestError(`${problem.label} : ${problem.reason}`);
    leadId = report.created[0]?.id ?? report.duplicates[0]?.id ?? null;
    // Sans identifiant : le prospect est suivi par un autre compte, un commercial ne le modifie pas
    if (leadId === null)
      throw new BadRequestError('Ce client existe déjà : quelqu’un d’autre le suit.');
    changeCompetitors('lead', leadId, { add: [id] });
  });
  res.json({ ...detail(id), leadId });
});

/* ---- Sur un client ------------------------------------------------------------------------------------------------- */

export const leadRoutes = createLeadRouter();

/** Concurrents chez qui est le prospect */
leadRoutes.patch('/', (req, res) => {
  const id = idParam(req);
  const body = parseBody(CompetitorChangeBody, req.body);
  transaction(() => changeCompetitors('lead', id, body));
  res.json(leadDetail(id));
});

/** Prix que le prospect dit payer chez un de ses concurrents */
leadRoutes.post('/prices', (req, res) => {
  const id = idParam(req);
  const body = parseBody(PriceBody.extend({ competitorId: z.number().int().positive() }), req.body);
  if (!leadCompetitors(id).some((competitor) => competitor.id === body.competitorId))
    throw new BadRequestError('Ajoute d’abord ce concurrent au client.');
  addPrice(body.competitorId, {
    amount: body.amount,
    unit: body.unit,
    plan: body.plan || null,
    note: body.note || null,
    leadId: id,
    observedAt: body.observedAt ?? null,
  });
  res.json(leadDetail(id));
});
