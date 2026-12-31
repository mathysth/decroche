/** Les fichiers que gardent les modules. Un fichier rangé chez un client suit ses droits, comme leurs données. */
import {
  fileName,
  FILES_PER_MODULE,
  renamedFile,
  type FileRules,
  type ModuleFile,
} from '../../../shared/files.js';
import { db, nowIso } from '../../db/index.js';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { assertLeadAccess } from '../accounts/access.js';
import { currentUser, currentUserId, salesScope } from '../accounts/context.js';
import { putContent, readContent, removeContent } from './content.js';

interface Row {
  id: number;
  name: string;
  size: number;
  clientId: number | null;
  authorId: number | null;
  author: string | null;
  addedAt: string;
  key: string;
}
const SELECT = `SELECT f.id, f.name, f.size, f.lead_id AS clientId, users.id AS authorId, users.name AS author,
    f.added_at AS addedAt, f.storage_key AS key
  FROM module_files f LEFT JOIN users ON users.id = f.added_by`;
const toFile = ({ authorId, author, key: _key, ...file }: Row): ModuleFile => ({
  ...file,
  addedBy: authorId === null ? null : { id: authorId, name: author ?? '' },
});

/** Les plus récents d'abord ; sans client, tous ceux que ce compte peut voir */
export function listFiles(moduleId: string, clientId?: number): ModuleFile[] {
  const rows = db()
    .prepare(
      `${SELECT} WHERE f.module_id = :module AND (:client IS NULL OR f.lead_id = :client)
         AND (f.lead_id IS NULL OR f.lead_id IN (
           SELECT id FROM live_leads WHERE :scope IS NULL OR assigned_user_id = :scope))
       ORDER BY f.added_at DESC, f.id DESC`,
    )
    .all({ module: moduleId, client: clientId ?? null, scope: salesScope() });
  return (rows as unknown as Row[]).map(toFile);
}

/** Celui d'un autre module, ou d'un client qu'on ne suit pas, n'existe pas */
function findFile(moduleId: string, id: number): Row {
  const row = db()
    .prepare(`${SELECT} WHERE f.module_id = ? AND f.id = ?`)
    .get(moduleId, id) as unknown as Row | undefined;
  if (!row) throw new NotFoundError('Fichier introuvable');
  if (row.clientId !== null) assertLeadAccess(row.clientId);
  return row;
}

/** `files` de module.json : ce que son auteur réserve, depuis une page */
export interface Asker {
  moduleId: string;
  fileRules?: FileRules;
}
function assertMay(
  { fileRules: rules = {} }: Asker,
  what: 'update' | 'remove' | null,
  file: { clientId: number | null; authorId: number | null },
): void {
  const user = currentUser();
  if (!user || user.role === 'admin') return;
  const who = what && rules[what];
  if (who === 'admin' || (rules.team === 'admin' && file.clientId === null))
    throw new AppError('Seul un administrateur peut faire ça.', 403);
  if (who === 'author' && file.authorId !== user.id)
    throw new AppError(
      'Seule la personne qui l’a ajouté peut faire ça, ou un administrateur.',
      403,
    );
}

/** Son droit de déposer ici, vérifié avant de recevoir le contenu */
export function assertMayAdd(asker: Asker, clientId: number | null): void {
  if (clientId !== null) assertLeadAccess(clientId);
  assertMay(asker, null, { clientId, authorId: null });
}
export async function addFile(
  asker: Asker,
  input: { name: string; clientId: number | null; content: Buffer },
): Promise<ModuleFile> {
  const { clientId, content } = input;
  const name = fileName(input.name);
  assertMayAdd(asker, clientId);
  if (!name) throw new AppError('Ce fichier n’a pas de nom.');
  if (!content.length) throw new AppError('Ce fichier est vide.');
  const { n } = db()
    .prepare('SELECT COUNT(*) AS n FROM module_files WHERE module_id = ?')
    .get(asker.moduleId) as { n: number };
  if (n >= FILES_PER_MODULE)
    throw new AppError('Ce module garde déjà trop de fichiers. Supprimes-en d’abord.', 409);
  const key = await putContent(content);
  try {
    const { lastInsertRowid } = db()
      .prepare(
        `INSERT INTO module_files (module_id, lead_id, name, size, storage_key, added_by, added_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(asker.moduleId, clientId, name, content.length, key, currentUserId(), nowIso());
    return toFile(findFile(asker.moduleId, Number(lastInsertRowid)));
  } catch (error) {
    // Client effacé pendant l'envoi : pas de contenu que personne ne retrouverait
    await removeContent(key).catch(() => undefined);
    throw error;
  }
}

/** Le contenu ne bouge jamais : seuls changent son nom et le client chez qui il est rangé */
export function updateFile(
  asker: Asker,
  { id, name, clientId }: { id: number; name?: string; clientId?: number | null },
): ModuleFile {
  const file = findFile(asker.moduleId, id);
  assertMay(asker, 'update', file);
  if (clientId !== undefined && clientId !== file.clientId) assertMayAdd(asker, clientId);
  const wanted = name === undefined ? file.name : renamedFile(file.name, name);
  if (!wanted) throw new AppError('Donne un nom à ce fichier.');
  db()
    .prepare('UPDATE module_files SET name = ?, lead_id = ? WHERE id = ?')
    .run(wanted, clientId === undefined ? file.clientId : clientId, id);
  return toFile(findFile(asker.moduleId, id));
}

export async function readFile(
  { moduleId }: Asker,
  id: number,
): Promise<{ name: string; content: Buffer }> {
  const { name, key } = findFile(moduleId, id);
  return { name, content: await readContent(key) };
}

/** Le contenu d'abord : s'il résiste, le fichier reste dans la liste et on peut réessayer */
async function erase({ id, key }: Pick<Row, 'id' | 'key'>): Promise<void> {
  await removeContent(key);
  db().prepare('DELETE FROM module_files WHERE id = ?').run(id);
}
export async function removeFile(asker: Asker, id: number): Promise<void> {
  const file = findFile(asker.moduleId, id);
  assertMay(asker, 'remove', file);
  await erase(file);
}

async function eraseWhere(column: 'lead_id' | 'module_id', value: number | string): Promise<void> {
  const files = db()
    .prepare(`SELECT id, storage_key AS key FROM module_files WHERE ${column} = ?`)
    .all(value) as unknown as Pick<Row, 'id' | 'key'>[];
  for (const file of files) await erase(file);
}
/** Avant d'effacer un client pour de bon : ceux de tous les modules */
export const eraseFilesOfLead = (leadId: number): Promise<void> => eraseWhere('lead_id', leadId);
/** Avant de désinstaller un module */
export const eraseFilesOfModule = (moduleId: string): Promise<void> =>
  eraseWhere('module_id', moduleId);
export const countFiles = (moduleId: string): number =>
  (
    db().prepare('SELECT COUNT(*) AS n FROM module_files WHERE module_id = ?').get(moduleId) as {
      n: number;
    }
  ).n;
