/** Delete, recover, erase: on a real throwaway database */

import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CurrentUser } from '../../../shared/accounts.js';
import { TRASH_DAYS } from '../../../shared/audit.js';
import { auditPage } from '../../db/audit.js';
import { sqliteError } from '../../db/functions.js';
import { db } from '../../db/index.js';
import { getLeadRow, insertLead, knownLeads, listLeads } from '../../db/leads.js';
import { createSale, updateSale } from '../../db/sales.js';
import { auditLog, leads } from '../../db/schema/index.js';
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

describe('deleted clients', () => {
  it('disappear everywhere, and come back whole', async () => {
    const user = await salesRep();
    const id = newLead('Villa Mirabel', user.id);
    runAsUser(user, () => trashClient(id));

    expect(() => getLeadRow(id)).toThrow();
    // Even for an admin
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

  it('can’t be restored by another salesperson', async () => {
    const id = newLead('Le Hangar', (await salesRep()).id);
    trashClient(id);
    const other = await salesRep();
    expect(listTrash(other.id)).toEqual([]);
    expect(() => restoreClient(id, other.id)).toThrow();
  });

  it('are erased after the delay, not before, and their name leaves the journal', async () => {
    const id = newLead('Studio Vauban');
    trashClient(id);
    await eraseExpired(silent, inDays(TRASH_DAYS - 1));
    expect(db().select().from(leads).where(eq(leads.id, id)).get()).toBeTruthy();

    await eraseExpired(silent, inDays(TRASH_DAYS + 1));
    expect(db().select().from(leads).where(eq(leads.id, id)).get()).toBeUndefined();
    const entries = auditPage(null).entries.filter(({ leadId }) => leadId === id);
    expect(entries.map(({ action }) => action)).toEqual(['client.erased', 'client.deleted']);
    expect(entries.every(({ subject }) => subject === null)).toBe(true);
  });

  it('wait if a module couldn’t erase what it keeps elsewhere', async () => {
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

describe('sales journal', () => {
  const input = {
    status: 'proposed' as const,
    soldOn: null,
    depositPercent: 30,
    lines: [],
    notes: null,
  };

  it('records what changed, and nothing if nothing changed', () => {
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

  it('keeps no line from an action that fails', () => {
    const before = auditPage(null).entries.length;
    const id = createSale(newLead('Péniche Alma'), 'Péniche Alma', input);
    expect(() =>
      auditedSale('sale.updated', id, () => {
        updateSale(id, { ...input, depositPercent: 10 });
        throw new Error('failed');
      }),
    ).toThrow('failed');
    expect(auditPage(null).entries).toHaveLength(before);
  });

  it('can’t be erased or changed', () => {
    const refusal = (query: { run: () => unknown }) => {
      try {
        query.run();
      } catch (error) {
        return String(sqliteError(error));
      }
      return null;
    };
    expect(refusal(db().delete(auditLog))).toMatch(/cannot be erased/);
    expect(refusal(db().update(auditLog).set({ user_name: 'x' }))).toMatch(/cannot be changed/);
  });
});
