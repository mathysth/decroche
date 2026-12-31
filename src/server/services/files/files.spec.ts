/** Les fichiers des modules, sur une vraie base et un vrai dossier jetables, sans S3 */
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  delete process.env.DOCUMENTS_S3_BUCKET;
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-files-'));
});

import type { CurrentUser } from '../../../shared/accounts.js';
import { db } from '../../db/index.js';
import { insertLead } from '../../db/leads.js';
import { setRegisteredModules } from '../../modules/registered.js';
import { runAsUser } from '../accounts/context.js';
import { createAccount } from '../accounts/index.js';
import { eraseExpired, trashClient } from '../leads/trash.js';
import {
  addFile,
  eraseFilesOfModule,
  listFiles,
  readFile,
  removeFile,
  updateFile,
} from './index.js';

const FILES = join(process.env.DATA_DIR!, 'files');
const stored = () => (existsSync(FILES) ? readdirSync(FILES).length : 0);
const lead = (assignedUserId: number | null = null) =>
  insertLead({
    name: 'Péniche Alma',
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'test',
    assignedUserId,
  });
const pdf = (clientId: number | null = null, name = 'Offre.pdf') => ({
  name,
  clientId,
  content: Buffer.from('%PDF'),
});
let accounts = 0;
async function salesRep(): Promise<CurrentUser> {
  const email = `camille${(accounts += 1)}@exemple.fr`;
  const { account } = await createAccount({
    name: 'Camille',
    email,
    role: 'sales',
    password: 'un-long-mot-de-passe',
  });
  return { id: account.id, name: 'Camille', email, role: 'sales' } as CurrentUser;
}
setRegisteredModules([]);

describe('fichiers des modules', () => {
  it('se gardent, se relisent et s’effacent, chacun chez son module', async () => {
    const mine = { moduleId: 'visits' };
    const before = stored();
    const file = await addFile(mine, pdf());
    expect(file).toMatchObject({ name: 'Offre.pdf', size: 4, clientId: null, addedBy: null });
    expect((await readFile(mine, file.id)).content.toString()).toBe('%PDF');
    expect(listFiles('other')).toEqual([]);
    await expect(readFile({ moduleId: 'other' }, file.id)).rejects.toThrow('introuvable');
    expect(updateFile(mine, { id: file.id, name: 'Devis' }).name).toBe('Devis.pdf');
    await removeFile(mine, file.id);
    expect(listFiles('visits')).toEqual([]);
    expect(stored()).toBe(before);
  });

  it('refuse un fichier vide', async () => {
    await expect(
      addFile({ moduleId: 'visits' }, { ...pdf(), content: Buffer.alloc(0) }),
    ).rejects.toThrow('vide');
  });

  it('cachent à un commercial ceux des clients qu’il ne suit pas', async () => {
    const mine = { moduleId: 'scope' };
    const rep = await salesRep();
    const own = await addFile(mine, pdf(lead(rep.id)));
    const other = await addFile(mine, pdf(lead()));
    const team = await addFile(mine, pdf());
    await runAsUser(rep, async () => {
      expect(listFiles('scope').map(({ id }) => id)).toEqual([team.id, own.id]);
      await expect(readFile(mine, other.id)).rejects.toThrow();
      expect(() => updateFile(mine, { id: own.id, clientId: other.clientId })).toThrow();
      await expect(addFile(mine, pdf(other.clientId))).rejects.toThrow();
    });
  });

  it('suivent ce que module.json réserve', async () => {
    const rep = await salesRep();
    const rules = { moduleId: 'rules', fileRules: { team: 'admin', remove: 'author' } as const };
    const team = await addFile(rules, pdf());
    const given = await addFile(rules, pdf(lead(rep.id)));
    await runAsUser(rep, async () => {
      await expect(addFile(rules, pdf())).rejects.toThrow('administrateur');
      expect(() => updateFile(rules, { id: team.id, name: 'x' })).toThrow('administrateur');
      expect(() => updateFile(rules, { id: given.id, clientId: null })).toThrow('administrateur');
      expect(updateFile(rules, { id: given.id, name: 'x' }).name).toBe('x.pdf');
      await expect(removeFile(rules, given.id)).rejects.toThrow('ajouté');
      const own = await addFile(rules, pdf(given.clientId));
      await removeFile(rules, own.id);
    });
  });

  it('partent avec leur client effacé, et avec leur module', async () => {
    const before = stored();
    const client = lead();
    await addFile({ moduleId: 'one' }, pdf(client));
    await addFile({ moduleId: 'two' }, pdf(client));
    trashClient(client);
    expect(listFiles('one')).toEqual([]);
    await eraseExpired(() => undefined, new Date(Date.now() + 90 * 86_400_000));
    expect(stored()).toBe(before);
    await addFile({ moduleId: 'one' }, pdf());
    await eraseFilesOfModule('one');
    expect(stored()).toBe(before);
  });

  it('ne suivent jamais une clé qui mène ailleurs', async () => {
    const { id } = await addFile({ moduleId: 'keys' }, pdf());
    db()
      .prepare('UPDATE module_files SET storage_key = ? WHERE id = ?')
      .run('files/../decroche.db', id);
    await expect(readFile({ moduleId: 'keys' }, id)).rejects.toThrow('stockage');
  });
});
