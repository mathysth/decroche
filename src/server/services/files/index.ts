/** The files that modules keep. A file stored under a client follows its rights, like their data. */
import { and, count, desc, eq, inArray, isNull, or, type SQL } from 'drizzle-orm';

import {
  fileName,
  FILES_PER_MODULE,
  renamedFile,
  type FileRules,
  type ModuleFile,
} from '../../../shared/files.js';
import { db, nowIso } from '../../db/index.js';
import { liveLeads, moduleFiles, users } from '../../db/schema/index.js';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { assertLeadAccess } from '../accounts/access.js';
import { currentUser, currentUserId, salesScope } from '../accounts/context.js';
import { putContent, readContent, removeContent } from './content.js';

const selectFiles = () =>
  db()
    .select({
      id: moduleFiles.id,
      name: moduleFiles.name,
      size: moduleFiles.size,
      clientId: moduleFiles.lead_id,
      authorId: users.id,
      author: users.name,
      addedAt: moduleFiles.added_at,
      key: moduleFiles.storage_key,
    })
    .from(moduleFiles)
    .leftJoin(users, eq(users.id, moduleFiles.added_by));
type Row = ReturnType<ReturnType<typeof selectFiles>['all']>[number];
const toFile = ({ authorId, author, key: _key, ...file }: Row): ModuleFile => ({
  ...file,
  addedBy: authorId === null ? null : { id: authorId, name: author ?? '' },
});

/** Most recent first; without a client, all those this account can see */
export function listFiles(moduleId: string, clientId?: number): ModuleFile[] {
  const scope = salesScope();
  const visibleLeads = db()
    .select({ id: liveLeads.id })
    .from(liveLeads)
    .where(scope === null ? undefined : eq(liveLeads.assigned_user_id, scope));
  return selectFiles()
    .where(
      and(
        eq(moduleFiles.module_id, moduleId),
        clientId === undefined ? undefined : eq(moduleFiles.lead_id, clientId),
        or(isNull(moduleFiles.lead_id), inArray(moduleFiles.lead_id, visibleLeads)),
      ),
    )
    .orderBy(desc(moduleFiles.added_at), desc(moduleFiles.id))
    .all()
    .map(toFile);
}

/** One belonging to another module, or to a client we don't follow, does not exist */
function findFile(moduleId: string, id: number): Row {
  const row = selectFiles()
    .where(and(eq(moduleFiles.module_id, moduleId), eq(moduleFiles.id, id)))
    .get();
  if (!row) throw new NotFoundError('File not found');
  if (row.clientId !== null) assertLeadAccess(row.clientId);
  return row;
}

/** `files` in module.json: what its author reserves, from a page */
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
    throw new AppError('Only an administrator can do that.', 403);
  if (who === 'author' && file.authorId !== user.id)
    throw new AppError('Only the person who added it, or an administrator, can do that.', 403);
}

/** Their right to upload here, checked before receiving the content */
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
  if (!name) throw new AppError('This file has no name.');
  if (!content.length) throw new AppError('This file is empty.');
  if (countFiles(asker.moduleId) >= FILES_PER_MODULE)
    throw new AppError('This module already keeps too many files. Delete some first.', 409);
  const key = await putContent(content);
  try {
    const { id } = db()
      .insert(moduleFiles)
      .values({
        module_id: asker.moduleId,
        lead_id: clientId,
        name,
        size: content.length,
        storage_key: key,
        added_by: currentUserId(),
        added_at: nowIso(),
      })
      .returning({ id: moduleFiles.id })
      .get();
    return toFile(findFile(asker.moduleId, id));
  } catch (error) {
    // Client erased during the upload: no content that nobody would ever find
    await removeContent(key).catch(() => undefined);
    throw error;
  }
}

/** The content never moves: only its name and the client it is stored under change */
export function updateFile(
  asker: Asker,
  { id, name, clientId }: { id: number; name?: string; clientId?: number | null },
): ModuleFile {
  const file = findFile(asker.moduleId, id);
  assertMay(asker, 'update', file);
  if (clientId !== undefined && clientId !== file.clientId) assertMayAdd(asker, clientId);
  const wanted = name === undefined ? file.name : renamedFile(file.name, name);
  if (!wanted) throw new AppError('Give this file a name.');
  db()
    .update(moduleFiles)
    .set({ name: wanted, lead_id: clientId === undefined ? file.clientId : clientId })
    .where(eq(moduleFiles.id, id))
    .run();
  return toFile(findFile(asker.moduleId, id));
}

export async function readFile(
  { moduleId }: Asker,
  id: number,
): Promise<{ name: string; content: Buffer }> {
  const { name, key } = findFile(moduleId, id);
  return { name, content: await readContent(key) };
}

/** The content first: if it resists, the file stays in the list and we can try again */
async function erase({ id, key }: Pick<Row, 'id' | 'key'>): Promise<void> {
  await removeContent(key);
  db().delete(moduleFiles).where(eq(moduleFiles.id, id)).run();
}
export async function removeFile(asker: Asker, id: number): Promise<void> {
  const file = findFile(asker.moduleId, id);
  assertMay(asker, 'remove', file);
  await erase(file);
}

async function eraseWhere(condition: SQL): Promise<void> {
  const files = db()
    .select({ id: moduleFiles.id, key: moduleFiles.storage_key })
    .from(moduleFiles)
    .where(condition)
    .all();
  for (const file of files) await erase(file);
}
/** Before erasing a client for good: those of all modules */
export const eraseFilesOfLead = (leadId: number): Promise<void> =>
  eraseWhere(eq(moduleFiles.lead_id, leadId));
/** Before uninstalling a module */
export const eraseFilesOfModule = (moduleId: string): Promise<void> =>
  eraseWhere(eq(moduleFiles.module_id, moduleId));
export const countFiles = (moduleId: string): number =>
  db().select({ n: count() }).from(moduleFiles).where(eq(moduleFiles.module_id, moduleId)).get()!.n;
