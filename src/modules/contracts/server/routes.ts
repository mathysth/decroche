/** Sous /api/modules/contracts, pour les administrateurs. Les contrats sont rangés par vente. */
import {
  auditedSale,
  BadRequestError,
  brandFontCss,
  createRouter,
  Day,
  documentPdf,
  draftDocumentText,
  getQuote,
  getSale,
  lineTotals,
  listSales,
  NotFoundError,
  OptionalText,
  parseBody,
  parseId,
  printed,
  QuoteClientBody,
  requireAdmin,
  sellerForQuote,
  sendPdf,
  signedPdf,
  signedPdfBody,
  today,
  updateSale,
  z,
} from '../../../sdk/server.js';
import {
  CONTRACT_TEXT_FIELDS,
  CONTRACT_TEXT_MAX,
  contractEnd,
  contractOf,
  type ContractTextField,
} from '../shared/contracts.js';
import { contractHtml } from './html.js';
import {
  acceptContract,
  contractTemplates,
  finalizeContract,
  readContract,
  readSignedContract,
  saveContract,
  saveContractTemplate,
  storeSignedContract,
} from './store.js';

export const routes = createRouter();
routes.use(requireAdmin);

const ContractBody = z.object({
  version: z.number().int().min(0),
  quoteId: z.number().int().positive().nullable(),
  client: QuoteClientBody,
  title: z.string().trim().min(1).max(200),
  startsOn: Day,
  commitmentMonths: z.number().int().min(1).max(120).nullable(),
  firstRecurringOn: Day.nullable(),
  balanceOn: Day.nullable(),
  services: z.string().trim().min(1).max(CONTRACT_TEXT_MAX),
  providerTerms: OptionalText(CONTRACT_TEXT_MAX),
  clientTerms: OptionalText(CONTRACT_TEXT_MAX),
  endTerms: OptionalText(CONTRACT_TEXT_MAX),
});

function requireContract(id: number) {
  const contract = readContract(id);
  if (!contract) throw new NotFoundError('Contrat introuvable');
  return contract;
}

routes.get('/', (_req, res) => {
  res.json(listSales({ scope: null }).filter(contractOf));
});

routes.get('/templates', (_req, res) => {
  res.json(contractTemplates());
});

routes.put('/templates/:field', (req, res) => {
  const field = parseBody(z.enum(CONTRACT_TEXT_FIELDS), req.params.field);
  const { text } = parseBody(z.object({ text: OptionalText(CONTRACT_TEXT_MAX) }), req.body);
  saveContractTemplate(field, text);
  res.json(contractTemplates());
});

const SECTIONS: Record<ContractTextField, string> = {
  services: 'Prestations et livrables du contrat',
  providerTerms: 'Conditions et obligations du prestataire',
  clientTerms: 'Conditions et obligations du client',
  endTerms: 'Fin du contrat, renouvellement et résiliation',
};
routes.post('/suggest', async (req, res) => {
  const { field, ...request } = parseBody(
    z.object({
      field: z.enum(CONTRACT_TEXT_FIELDS),
      instructions: z.string().trim().min(1).max(4000),
      current: z.string().max(CONTRACT_TEXT_MAX),
      context: z.string().max(2000),
    }),
    req.body,
  );
  res.json(
    await draftDocumentText({ ...request, section: SECTIONS[field], limit: CONTRACT_TEXT_MAX }),
  );
});

routes.get('/:id', (req, res) => {
  const id = parseId(req.params.id);
  getSale(id, null);
  res.json(readContract(id));
});

routes.put('/:id', (req, res) => {
  const id = parseId(req.params.id);
  const sale = getSale(id, null);
  const { version, quoteId, client, ...terms } = parseBody(ContractBody, req.body);
  if (quoteId !== null && !sale.quotes.some((quote) => quote.id === quoteId))
    throw new BadRequestError('Choisis un devis de cette vente.');
  const quote = quoteId === null ? null : getQuote(quoteId);
  const amounts = quote?.content ?? sale;
  const totals = lineTotals(amounts.lines);
  const recurring = totals.monthlyCents + totals.yearlyCents > 0;
  if (recurring && terms.commitmentMonths === null)
    throw new BadRequestError('Indique la durée d’engagement pour les paiements récurrents.');
  const end = contractEnd(terms);
  if (
    terms.firstRecurringOn &&
    (terms.firstRecurringOn < terms.startsOn || (end && terms.firstRecurringOn >= end))
  )
    throw new BadRequestError(
      'La première échéance doit être comprise dans la durée d’engagement.',
    );
  if (terms.balanceOn && terms.balanceOn < terms.startsOn)
    throw new BadRequestError(
      'Le paiement unique ou le solde ne peut pas précéder le début du contrat.',
    );
  const content = {
    seller: sellerForQuote(),
    client,
    lines: amounts.lines,
    depositPercent: amounts.depositPercent,
    details: quote?.content.details ?? null,
  };
  const snapshot = { ...terms, quoteId, quoteNumber: quote?.number ?? null, content };
  if (!auditedSale('contract.saved', id, () => saveContract(id, version, snapshot)))
    throw new BadRequestError(
      'Le contrat a été modifié ou validé ailleurs. Rouvre-le pour récupérer sa dernière version.',
    );
  res.json(requireContract(id));
});

routes.post('/:id/finalize', (req, res) => {
  const id = parseId(req.params.id);
  const { version } = parseBody(z.object({ version: z.number().int().positive() }), req.body);
  if (!auditedSale('contract.finalized', id, () => finalizeContract(id, version)))
    throw new BadRequestError(
      'Le contrat a été modifié ou validé ailleurs. Rouvre-le avant de le valider.',
    );
  res.json(requireContract(id));
});

routes.post('/:id/accept', (req, res) => {
  const id = parseId(req.params.id);
  const { acceptedOn } = parseBody(z.object({ acceptedOn: Day }), req.body);
  if (acceptedOn > today())
    throw new BadRequestError('Indique la date à laquelle le client a déjà accepté.');
  const contract = auditedSale('contract.accepted', id, () => {
    const sale = getSale(id, null);
    const current = requireContract(id);
    if (current.acceptedOn) return current;
    if (!current.finalizedAt || sale.status === 'lost')
      throw new BadRequestError(
        'Valide le contrat d’une vente ouverte avant de noter son acceptation.',
      );
    acceptContract(id, acceptedOn);
    updateSale(id, {
      status: sale.status === 'proposed' ? 'sold' : sale.status,
      soldOn: sale.soldOn ?? acceptedOn,
      lines: current.content.lines,
      depositPercent: current.content.depositPercent,
      notes: sale.notes,
    });
    return requireContract(id);
  });
  res.json(contract);
});

routes.get('/:id/pdf', async (req, res) => {
  const id = parseId(req.params.id);
  const contract = requireContract(id);
  const pdf = await printed(async () => documentPdf(contractHtml(contract, await brandFontCss())));
  sendPdf(res, pdf, `contrat-${id}`, req.query.download === '1');
});

routes.post('/:id/signed', signedPdfBody, (req, res) => {
  const id = parseId(req.params.id);
  if (!requireContract(id).finalizedAt)
    throw new BadRequestError('Valide le contrat avant d’y joindre le PDF signé.');
  const pdf = signedPdf(req.body);
  res.json(auditedSale('contract.signed', id, () => storeSignedContract(id, pdf)));
});

routes.get('/:id/signed', (req, res) => {
  const id = parseId(req.params.id);
  sendPdf(res, readSignedContract(id), `contrat-${id}-signe`, true);
});
