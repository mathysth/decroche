import { raw, type Request } from 'express';

import {
  assertLeadAccess,
  BadRequestError,
  createLeadRouter,
  createRouter,
  currentUser,
  ForbiddenError,
  idParam,
  parseBody,
  parseId,
  requireAdmin,
  z,
} from '../../../sdk/server.js';
import { MAX_BYTES, NAME_MAX, renamed } from '../shared/documents.js';
import { readFile } from './files.js';
import {
  addDocument,
  deleteDocument,
  findDocument,
  listDocuments,
  moveDocument,
  renameDocument,
} from './store.js';

/** Un Mac envoie « é » en deux signes : remis en un seul, le nom se cherche et se compare */
const Named = z.object({ name: z.string().normalize('NFC').trim().min(1).max(NAME_MAX) });
/** Vers le dossier d'un client, ou `null` : à la racine, pour toute l'équipe */
const Moved = z.object({ client: z.number().int().positive().nullable() });
const fileBody = raw({ type: 'application/octet-stream', limit: MAX_BYTES });

async function store(req: Request, leadId: number | null): Promise<void> {
  const { name } = parseBody(Named, req.query);
  if (!Buffer.isBuffer(req.body) || !req.body.length)
    throw new BadRequestError('Ce fichier est vide.');
  await addDocument(leadId, name, req.body);
}

/** Sous /api/leads/:id/modules/documents : le client est déjà vérifié pour ce compte */
export const leadRoutes = createLeadRouter();
leadRoutes.get('/', (req, res) => {
  res.json(listDocuments(idParam(req)));
});
leadRoutes.post('/', fileBody, async (req, res) => {
  await store(req, idParam(req));
  res.json({ ok: true });
});

/** Sous /api/modules/documents : tous ceux que ce compte peut voir. Seul un administrateur change ceux de l'équipe. */
export const routes = createRouter();
routes.get('/', (_req, res) => {
  res.json(listDocuments());
});
routes.post('/', requireAdmin, fileBody, async (req, res) => {
  await store(req, null);
  res.json({ ok: true });
});

/** Toujours enregistré, jamais ouvert par le navigateur : un fichier peut contenir n'importe quoi */
routes.get('/:file/content', async (req, res) => {
  const { name, key } = findDocument(parseId(req.params.file));
  const content = await readFile(key);
  res
    .attachment(name)
    .type('application/octet-stream')
    .setHeader('cache-control', 'private, no-store')
    .send(Buffer.from(content));
});

function changeable(req: Request) {
  const file = findDocument(parseId(req.params.file));
  if (file.leadId === null && currentUser()?.role !== 'admin') throw new ForbiddenError();
  return file;
}
routes.patch('/:file', (req, res) => {
  const { id, name } = changeable(req);
  const change = parseBody(z.union([Moved, Named]), req.body);
  if ('client' in change) {
    if (change.client !== null) assertLeadAccess(change.client);
    else if (currentUser()?.role !== 'admin') throw new ForbiddenError();
    moveDocument(id, change.client);
  } else renameDocument(id, renamed(name, change.name));
  res.json({ ok: true });
});
routes.delete('/:file', async (req, res) => {
  await deleteDocument(changeable(req));
  res.json({ ok: true });
});
