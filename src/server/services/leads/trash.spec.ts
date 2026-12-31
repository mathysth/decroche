/** Supprimer, récupérer, effacer : sur une vraie base jetable */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-trash-'));
});

import type { CurrentUser } from '../../../shared/accounts.js';
import { TRASH_DAYS } from '../../../shared/audit.js';
import { auditPage } from '../../db/audit.js';
import { db } from '../../db/index.js';
import { getLeadRow, insertLead, knownLeads, listLeads } from '../../db/leads.js';
import { createSale, updateSale } from '../../db/sales.js';
import { setRegisteredModules } from '../../modules/registered.js';
import { assertLeadAccess } from '../accounts/access.js';
import { runAsUser } from '../accounts/context.js';
import { createAccount } from '../accounts/index.js';
import { auditedSale } from '../sales/audited.js';
import { eraseExpired, listTrash, restoreClient, trashClient } from './trash.js';

const silent = () => undefined;
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
const newLead = (name: string, assignedUserId: number | null = null) =>
  insertLead({
    name,
    website: null,
    email: null,
    phone: null,
    city: null,
    notes: null,
    source: 'test',
    assignedUserId,
  });
const last = () => auditPage(null).entries[0]!;

let accounts = 0;
async function salesRep(): Promise<CurrentUser> {
  accounts += 1;
  const { account } = await createAccount({
    name: `Camille ${accounts}`,
    email: `camille${accounts}@exemple.fr`,
    role: 'sales',
    password: 'un-long-mot-de-passe',
  });
  return {
    id: account.id,
    name: `Camille ${accounts}`,
    email: `camille${accounts}@exemple.fr`,
    role: 'sales',
  } as CurrentUser;
}

beforeEach(() => setRegisteredModules([]));

describe('clients supprimés', () => {
  it('disparaissent partout, et reviennent entiers', async () => {
    const user = await salesRep();
    const id = newLead('Villa Mirabel', user.id);
    runAsUser(user, () => trashClient(id));

    expect(() => getLeadRow(id)).toThrow();
    // Même pour un administrateur
    expect(() => assertLeadAccess(id)).toThrow();
    expect(listLeads({}).some((lead) => lead.id === id)).toBe(false);
    expect(knownLeads().some((lead) => lead.id === id)).toBe(false);
    expect(listTrash(user.id)).toMatchObject([{ id, name: 'Villa Mirabel', deletedBy: user.name }]);
    expect(last()).toMatchObject({
      action: 'client.deleted',
      leadId: id,
      subject: 'Villa Mirabel',
      userName: user.name,
    });

    restoreClient(id, user.id);
    expect(getLeadRow(id).name).toBe('Villa Mirabel');
    expect(listTrash(user.id)).toEqual([]);
    expect(last().action).toBe('client.restored');
  });

  it('ne se récupèrent pas par un autre commercial', async () => {
    const id = newLead('Le Hangar', (await salesRep()).id);
    trashClient(id);
    const other = await salesRep();
    expect(listTrash(other.id)).toEqual([]);
    expect(() => restoreClient(id, other.id)).toThrow();
  });

  it('s’effacent après le délai, pas avant, et leur nom quitte le journal', async () => {
    const id = newLead('Studio Vauban');
    trashClient(id);
    await eraseExpired(silent, inDays(TRASH_DAYS - 1));
    expect(db().prepare('SELECT 1 FROM leads WHERE id = ?').get(id)).toBeTruthy();

    await eraseExpired(silent, inDays(TRASH_DAYS + 1));
    expect(db().prepare('SELECT 1 FROM leads WHERE id = ?').get(id)).toBeUndefined();
    const entries = auditPage(null).entries.filter(({ leadId }) => leadId === id);
    expect(entries.map(({ action }) => action)).toEqual(['client.erased', 'client.deleted']);
    expect(entries.every(({ subject }) => subject === null)).toBe(true);
  });

  it('attendent si un module n’a pas pu effacer ce qu’il garde ailleurs', async () => {
    const beforeDelete = vi.fn().mockRejectedValueOnce(new Error('en panne'));
    setRegisteredModules([
      {
        manifest: {
          id: 'pages',
          name: 'Pages',
          description: 'Pages',
          version: '1.0.0',
          enabledByDefault: true,
        },
        lead: { beforeDelete },
      },
    ]);
    const id = newLead('Halle Nord');
    trashClient(id);
    await eraseExpired(silent, inDays(TRASH_DAYS + 1));
    expect(listTrash(null).some((client) => client.id === id)).toBe(true);
    await eraseExpired(silent, inDays(TRASH_DAYS + 1));
    expect(listTrash(null).some((client) => client.id === id)).toBe(false);
  });
});

describe('journal des ventes', () => {
  const input = {
    status: 'proposed' as const,
    soldOn: null,
    depositPercent: 30,
    lines: [],
    notes: null,
  };

  it('note ce qui a changé, et rien si rien n’a changé', () => {
    const leadId = newLead('Garage du Port');
    const id = auditedSale('sale.created', null, () => createSale(leadId, 'Garage du Port', input));
    expect(last()).toMatchObject({ action: 'sale.created', saleId: id, leadId });

    auditedSale('sale.updated', id, () => updateSale(id, { ...input, depositPercent: 50 }));
    expect(last()).toMatchObject({
      action: 'sale.updated',
      marks: {},
      changes: [{ field: 'depositPercent', before: 30, after: 50 }],
    });

    const before = last().id;
    auditedSale('sale.updated', id, () => updateSale(id, { ...input, depositPercent: 50 }));
    expect(last().id).toBe(before);
  });

  it('ne garde aucune ligne d’un geste qui échoue', () => {
    const before = auditPage(null).entries.length;
    const id = createSale(newLead('Péniche Alma'), 'Péniche Alma', input);
    expect(() =>
      auditedSale('sale.updated', id, () => {
        updateSale(id, { ...input, depositPercent: 10 });
        throw new Error('raté');
      }),
    ).toThrow('raté');
    expect(auditPage(null).entries).toHaveLength(before);
  });

  it('ne s’efface pas et ne se modifie pas', () => {
    expect(() => db().exec('DELETE FROM audit_log')).toThrow(/ne s'efface pas/);
    expect(() => db().exec("UPDATE audit_log SET user_name = 'x'")).toThrow(/ne se modifie pas/);
  });
});
