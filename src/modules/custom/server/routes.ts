/** Adresses des modules faits dans l'interface : les définir est réservé à un administrateur, s'en servir suit leurs droits */
import {
  createLeadRouter,
  createRouter,
  idParam,
  NotFoundError,
  parseBody,
  parseId,
  requireAdmin,
  z,
} from '../../../sdk/server.js';

import { findField, LIMITS, MODULE_ID } from '../shared/definition.js';
import { readWanted } from '../shared/entries.js';
import { ENGLISH, FRENCH, type Words } from '../shared/values.js';
import { exportCsv, importCsv } from './csv.js';
import {
  createModule,
  deleteModule,
  getOwned,
  listModules,
  setModuleOn,
  updateModule,
  usableModule,
} from './definitions.js';
import { draftDefinition } from './draft.js';
import {
  createEntry,
  deleteEntry,
  entriesOfLead,
  findEntries,
  getEntry,
  listEntries,
  readBoard,
  restoreEntry,
  updateEntry,
} from './entries.js';
import { fromFile, parseDefinition, toFile } from './schema.js';

export const routes = createRouter();

const REFUSAL = 'Ce module ne peut pas être enregistré :';
const words = (lang: unknown): Words => (lang === 'en' ? ENGLISH : FRENCH);
const moduleId = (value: unknown): string => {
  if (typeof value !== 'string' || !MODULE_ID.test(value))
    throw new NotFoundError('Module introuvable');
  return value;
};
/** « Chantiers 2027 » → chantiers-2027 : le nom du fichier n'a que des lettres simples */
const fileName = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'module';

/* ---- Les définir ------------------------------------------------------------------------------------------------------- */

const definitions = createRouter();
definitions.use(requireAdmin);
definitions.get('/', (_req, res) => {
  res.json(listModules());
});
definitions.post('/', (req, res) => {
  res.status(201).json(createModule(parseDefinition(req.body, REFUSAL)));
});
/** Un fichier partagé, relu avant d'être montré : rien n'est créé */
definitions.post('/read-file', (req, res) => {
  res.json(fromFile(req.body));
});
definitions.post('/draft', async (req, res) => {
  const { text } = parseBody(z.object({ text: z.string().trim().min(3).max(2000) }), req.body);
  res.json(await draftDefinition(text));
});
definitions.get('/:module', (req, res) => {
  res.json(getOwned(moduleId(req.params.module)));
});
definitions.put('/:module', (req, res) => {
  const { definition, seen } = parseBody(
    z.object({ definition: z.unknown(), seen: z.string().max(40) }),
    req.body,
  );
  res.json(
    updateModule(
      moduleId(req.params.module),
      parseDefinition(definition, REFUSAL),
      seen,
      words(req.query.lang),
    ),
  );
});
definitions.put('/:module/enabled', (req, res) => {
  const { enabled } = parseBody(z.object({ enabled: z.boolean() }), req.body);
  setModuleOn(moduleId(req.params.module), enabled);
  res.json(listModules());
});
definitions.delete('/:module', (req, res) => {
  deleteModule(moduleId(req.params.module));
  res.json(listModules());
});
definitions.get('/:module/file', (req, res) => {
  const module = getOwned(moduleId(req.params.module));
  res
    .attachment(`${fileName(module.name)}.module.json`)
    .type('application/json')
    .send(`${JSON.stringify(toFile(module), null, 2)}\n`);
});
/** Même éteint : on emporte tout avant de le supprimer */
definitions.get('/:module/entries.csv', (req, res) => {
  const module = getOwned(moduleId(req.params.module));
  res
    .attachment(`${fileName(module.name)}.csv`)
    .type('text/csv; charset=utf-8')
    .send(exportCsv(module, readWanted({}, module), words(req.query.lang)));
});
routes.use('/definitions', definitions);

/* ---- S'en servir --------------------------------------------------------------------------------------------------------- */

routes.get('/search', (req, res) => {
  const text = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
  res.json(text.length > 1 ? findEntries(text, 6) : []);
});

const Values = z.object({ values: z.record(z.string(), z.unknown()) });

routes.get('/:module/entries', (req, res) => {
  const module = usableModule(moduleId(req.params.module));
  res.json(listEntries(module, readWanted(req.query, module)));
});
routes.get('/:module/entries.csv', (req, res) => {
  const module = usableModule(moduleId(req.params.module));
  res
    .attachment(`${fileName(module.name)}.csv`)
    .type('text/csv; charset=utf-8')
    .send(exportCsv(module, readWanted(req.query, module), words(req.query.lang)));
});
routes.get('/:module/board/:field', (req, res) => {
  const module = usableModule(moduleId(req.params.module));
  const field = findField(module, String(req.params.field));
  if (field?.type !== 'choice') throw new NotFoundError('Champ introuvable');
  res.json(readBoard(module, field, readWanted(req.query, module)));
});
routes.post('/:module/entries', (req, res) => {
  const module = usableModule(moduleId(req.params.module));
  res.status(201).json(createEntry(module, parseBody(Values, req.body).values));
});
routes.post('/:module/import', (req, res) => {
  const module = usableModule(moduleId(req.params.module));
  const { text, write } = parseBody(
    z.object({ text: z.string().min(1).max(LIMITS.csv), write: z.boolean() }),
    req.body,
  );
  res.json(importCsv(module, text, write));
});
routes.get('/:module/entries/:id', (req, res) => {
  res.json(getEntry(usableModule(moduleId(req.params.module)), parseId(req.params.id)));
});
routes.patch('/:module/entries/:id', (req, res) => {
  const module = usableModule(moduleId(req.params.module));
  res.json(updateEntry(module, parseId(req.params.id), parseBody(Values, req.body).values));
});
routes.delete('/:module/entries/:id', (req, res) => {
  deleteEntry(usableModule(moduleId(req.params.module)), parseId(req.params.id));
  res.json({ ok: true });
});
routes.post('/:module/entries/:id/restore', (req, res) => {
  res.json(restoreEntry(usableModule(moduleId(req.params.module)), parseId(req.params.id)));
});

/** Sur un client : ses entrées, une fois vérifié que ce compte y a droit */
export const leadRoutes = createLeadRouter();
leadRoutes.get('/:module', (req, res) => {
  res.json(entriesOfLead(usableModule(moduleId(req.params.module)), idParam(req)));
});
