/** Ce qu'on sait de chaque document ; son contenu est dans le stockage (files.ts) */
import {
  assertLeadAccess,
  db,
  NotFoundError,
  nowIso,
  salesScope,
  type ModuleMigration,
} from '../../../sdk/server.js';
import type { StoredDocument } from '../shared/documents.js';
import { putFile, removeFile } from './files.js';

export const migrations: ModuleMigration[] = [
  // Sans client : un document pour toute l'équipe
  `CREATE TABLE documents_files (
     id INTEGER PRIMARY KEY,
     lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     size INTEGER NOT NULL,
     added_at TEXT NOT NULL,
     storage_key TEXT NOT NULL
   );
   CREATE INDEX documents_files_lead ON documents_files(lead_id)`,
];

interface Row extends Omit<StoredDocument, 'client'> {
  clientId: number | null;
  clientName: string | null;
}

/** Ceux d'un client ; sans `leadId`, tous ceux que ce compte peut voir */
export function listDocuments(leadId: number | null = null): StoredDocument[] {
  const scope = salesScope();
  const rows = db()
    .prepare(
      `SELECT files.id, files.name, files.size, files.added_at AS addedAt,
              leads.id AS clientId, COALESCE(leads.name, leads.website) AS clientName
       FROM documents_files AS files LEFT JOIN live_leads AS leads ON leads.id = files.lead_id
       WHERE (files.lead_id IS NULL OR leads.id IS NOT NULL)
         AND (:lead IS NULL OR files.lead_id = :lead)
         AND (:scope IS NULL OR files.lead_id IS NULL OR leads.assigned_user_id = :scope)
       ORDER BY files.added_at DESC, files.id DESC`,
    )
    .all({ lead: leadId, scope }) as unknown as Row[];
  return rows.map(({ clientId, clientName, ...file }) => ({
    ...file,
    client: clientId === null ? null : { id: clientId, name: clientName ?? '' },
  }));
}

export async function addDocument(
  leadId: number | null,
  name: string,
  content: Buffer,
): Promise<void> {
  const key = await putFile(content);
  try {
    db()
      .prepare(
        'INSERT INTO documents_files (lead_id, name, size, added_at, storage_key) VALUES (?, ?, ?, ?, ?)',
      )
      .run(leadId, name, content.length, nowIso(), key);
  } catch (error) {
    // Client effacé pendant l'envoi : pas de fichier sans personne pour le retrouver
    await removeFile(key).catch(() => undefined);
    throw error;
  }
}

interface Found {
  id: number;
  name: string;
  leadId: number | null;
  key: string;
}

/** Celui d'un client qu'on ne suit pas n'existe pas */
export function findDocument(id: number): Found {
  const row = db()
    .prepare(
      'SELECT id, name, lead_id AS leadId, storage_key AS key FROM documents_files WHERE id = ?',
    )
    .get(id) as Found | undefined;
  if (!row) throw new NotFoundError('Document introuvable');
  if (row.leadId !== null) assertLeadAccess(row.leadId);
  return row;
}

export function renameDocument(id: number, name: string): void {
  db().prepare('UPDATE documents_files SET name = ? WHERE id = ?').run(name, id);
}

/** Le fichier ne bouge pas dans le stockage : seul son dossier change */
export function moveDocument(id: number, leadId: number | null): void {
  db().prepare('UPDATE documents_files SET lead_id = ? WHERE id = ?').run(leadId, id);
}

/** Le fichier d'abord : s'il résiste, le document reste dans la liste et on peut réessayer */
export async function deleteDocument({ id, key }: Pick<Found, 'id' | 'key'>): Promise<void> {
  await removeFile(key);
  db().prepare('DELETE FROM documents_files WHERE id = ?').run(id);
}

/** Avant d'effacer un client pour de bon */
export async function deleteDocumentsOf(leadId: number): Promise<void> {
  const files = db()
    .prepare('SELECT id, storage_key AS key FROM documents_files WHERE lead_id = ?')
    .all(leadId) as unknown as Pick<Found, 'id' | 'key'>[];
  for (const file of files) await deleteDocument(file);
}
