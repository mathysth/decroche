/** Accounts, sessions and rights, on a real SQLite database in a temporary folder. */

import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

import type { CurrentUser } from '../../../shared/accounts.js';
import { SESSION_TOUCH_MS, SESSION_TTL_MS, sessionTokenHash } from '../../auth.js';
import { db } from '../../db/index.js';
import { addCall, getLeadRow, insertLead, listLeads } from '../../db/leads.js';
import { callLogs, leadEvents, leads, sessions, users } from '../../db/schema/index.js';
import { TooManyAttemptsError, UnauthorizedError } from '../../routes/http.js';
import { assertLeadAccess, assertLeadsAccess } from './access.js';
import { runAsUser } from './context.js';
import {
  bootstrapAccounts,
  changeOwnPassword,
  createAccount,
  EMAIL_SLOWDOWN_AFTER,
  EMAIL_SLOWDOWN_MS,
  login,
  resetLoginLimits,
  resetPassword,
  setupAllowed,
  updateAccount,
} from './index.js';
import { countUsers, findUserByEmail, sessionUser, toCurrentUser } from './store.js';

const meta = { ip: '1.2.3.4', userAgent: 'spec' };
const local = { production: false, host: '127.0.0.1' };
const exposed = { production: true, host: '0.0.0.0' };
const noSecrets = { email: undefined, password: undefined, name: undefined };

function wipe(): void {
  for (const table of [sessions, callLogs, leadEvents, leads, users]) db().delete(table).run();
  resetLoginLimits();
}

async function admin(): Promise<CurrentUser> {
  await bootstrapAccounts(
    {
      ...exposed,
      bootstrapAdmin: { ...noSecrets, email: 'admin@exemple.fr', password: 'mot-de-passe-admin' },
    },
    () => undefined,
  );
  return toCurrentUser(findUserByEmail('admin@exemple.fr')!);
}

const FIRST_ADMIN = 'premier@exemple.fr';
const log = () => undefined;

beforeEach(wipe);

describe('bootstrapAccounts', () => {
  it('refuses to start live without an account or a secret', async () => {
    const result = await bootstrapAccounts({ ...exposed, bootstrapAdmin: noSecrets }, log);
    expect(result.ok).toBe(false);
    expect(countUsers()).toBe(0);
  });

  it('locally without a secret: no account is created, the sign-in page offers to create one', async () => {
    const result = await bootstrapAccounts({ ...local, bootstrapAdmin: noSecrets }, log);
    expect(result.ok).toBe(true);
    expect(countUsers()).toBe(0);
    expect(setupAllowed(local)).toBe(true);
    expect(setupAllowed(exposed)).toBe(false);
  });

  it('refuses a bootstrap password that is too short', async () => {
    const result = await bootstrapAccounts(
      { ...exposed, bootstrapAdmin: { ...noSecrets, password: 'court' } },
      log,
    );
    expect(result.ok).toBe(false);
  });

  it('creates the first admin and assigns the existing data to them', async () => {
    const leadId = insertLead({
      name: 'Studio',
      website: null,
      email: null,
      phone: null,
      city: null,
      notes: null,
      source: 'manual',
    });
    addCall(leadId, 'other', null);
    const result = await bootstrapAccounts(
      {
        ...exposed,
        bootstrapAdmin: { ...noSecrets, email: FIRST_ADMIN, password: 'mot-de-passe-admin' },
      },
      log,
    );
    expect(result.ok).toBe(true);
    const row = findUserByEmail(FIRST_ADMIN)!;
    expect(row.role).toBe('admin');
    expect(getLeadRow(leadId).assigned_user_id).toBe(row.id);
    const call = db().select().from(callLogs).where(eq(callLogs.lead_id, leadId)).get()!;
    expect(call.user_id).toBe(row.id);
    await expect(login(FIRST_ADMIN, 'mot-de-passe-admin', meta)).resolves.toBeTruthy();
  });

  it('ignores the secrets when accounts exist', async () => {
    await admin();
    await bootstrapAccounts(
      {
        ...exposed,
        bootstrapAdmin: { ...noSecrets, email: 'autre@exemple.fr', password: 'mot-de-passe-autre' },
      },
      log,
    );
    expect(countUsers()).toBe(1);
  });
});

describe('login and sessions', () => {
  it('opens a session with the right password, email case-insensitive', async () => {
    await admin();
    const session = await login(' Admin@Exemple.FR ', 'mot-de-passe-admin', meta);
    expect(session.user.email).toBe('admin@exemple.fr');
    expect(sessionUser(sessionTokenHash(session.token))?.user.id).toBe(session.user.id);
  });

  it('same error for an unknown email, a wrong password or a deactivated account', async () => {
    const owner = await admin();
    const created = await createAccount({
      name: 'Léa',
      email: 'lea@exemple.fr',
      role: 'sales',
      password: 'mot-de-passe-lea',
    });
    updateAccount(created.account.id, { active: false });
    for (const [email, password] of [
      ['personne@exemple.fr', 'mot-de-passe-admin'],
      [owner.email, 'faux-mot-de-passe'],
      ['lea@exemple.fr', 'mot-de-passe-lea'],
    ] as const) {
      await expect(login(email, password, { ...meta, ip: email })).rejects.toThrow(
        UnauthorizedError,
      );
    }
  });

  it('lets nobody lock out an admin by failing in their place', async () => {
    const owner = await admin();
    for (let i = 0; i < 10; i += 1)
      await expect(login(owner.email, 'faux', { ...meta, ip: '10.0.0.1' })).rejects.toThrow(
        UnauthorizedError,
      );
    await expect(
      login(owner.email, 'mot-de-passe-admin', { ...meta, ip: '10.0.0.1' }),
    ).rejects.toThrow(TooManyAttemptsError);
    await expect(
      login(owner.email, 'mot-de-passe-admin', { ...meta, ip: '10.0.0.2' }),
    ).resolves.toBeTruthy();
  });

  it('slows down, without blocking, an email tried from many addresses', async () => {
    const owner = await admin();
    const attempts = Array.from({ length: EMAIL_SLOWDOWN_AFTER }, (_, i) =>
      login(owner.email, 'faux', { ...meta, ip: `10.0.0.${i}` }).catch((error: unknown) => error),
    );
    for (const result of await Promise.all(attempts))
      expect(result).toBeInstanceOf(UnauthorizedError);
    const start = Date.now();
    await expect(
      login(owner.email, 'mot-de-passe-admin', { ...meta, ip: '10.0.1.1' }),
    ).resolves.toBeTruthy();
    expect(Date.now() - start).toBeGreaterThanOrEqual(EMAIL_SLOWDOWN_MS - 50);
  }, 30_000);

  it('counts attempts started at the same time', async () => {
    const owner = await admin();
    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        login(owner.email, 'faux', meta).catch((error: unknown) => error),
      ),
    );
    expect(results.filter((error) => error instanceof UnauthorizedError)).toHaveLength(10);
    expect(results.filter((error) => error instanceof TooManyAttemptsError)).toHaveLength(15);

    const changes = await Promise.all(
      Array.from({ length: 25 }, () =>
        changeOwnPassword(owner.id, 'faux', 'nouveau-mot-de-passe', null).catch(
          (error: unknown) => error,
        ),
      ),
    );
    expect(changes.filter((error) => error instanceof TooManyAttemptsError)).toHaveLength(15);
  }, 30_000);

  it('doesn’t count successful sign-ins', async () => {
    const owner = await admin();
    for (let i = 0; i < 12; i += 1)
      await expect(login(owner.email, 'mot-de-passe-admin', meta)).resolves.toBeTruthy();
  }, 30_000);

  it('refuses an account deactivated during the computation', async () => {
    await admin();
    const { account } = await createAccount({
      name: 'Léa',
      email: 'lea@exemple.fr',
      role: 'sales',
      password: 'mot-de-passe-lea',
    });
    const pending = login('lea@exemple.fr', 'mot-de-passe-lea', meta);
    updateAccount(account.id, { active: false });
    await expect(pending).rejects.toThrow(UnauthorizedError);
  });

  it('blocks an IP address after 10 failures, whatever the email', async () => {
    const owner = await admin();
    for (let i = 0; i < 10; i += 1)
      await expect(login(`x${i}@exemple.fr`, 'faux', meta)).rejects.toThrow(UnauthorizedError);
    await expect(login(owner.email, 'mot-de-passe-admin', meta)).rejects.toThrow(
      TooManyAttemptsError,
    );
  });

  it('expires after 30 days without a visit and is extended on each visit', async () => {
    await admin();
    const session = await login('admin@exemple.fr', 'mot-de-passe-admin', meta);
    const hash = sessionTokenHash(session.token);
    const start = Date.now();
    expect(sessionUser(hash, new Date(start + 1000))?.touched).toBe(false);
    const later = new Date(start + SESSION_TOUCH_MS + 1000);
    expect(sessionUser(hash, later)?.touched).toBe(true);
    expect(sessionUser(hash, new Date(later.getTime() + SESSION_TTL_MS - 1000))).not.toBeNull();
    expect(sessionUser(hash, new Date(later.getTime() + 2 * SESSION_TTL_MS))).toBeNull();
  });

  it('deactivating an account or resetting its password closes its sessions', async () => {
    await admin();
    const created = await createAccount({
      name: 'Léa',
      email: 'lea@exemple.fr',
      role: 'sales',
      password: null,
    });
    expect(created.generatedPassword).toBeTruthy();
    const first = await login('lea@exemple.fr', created.generatedPassword!, meta);
    const reset = await resetPassword(created.account.id, null);
    expect(sessionUser(sessionTokenHash(first.token))).toBeNull();
    const second = await login('lea@exemple.fr', reset.generatedPassword!, meta);
    updateAccount(created.account.id, { active: false });
    expect(sessionUser(sessionTokenHash(second.token))).toBeNull();
  });

  it('changing your password keeps the current session and closes the others', async () => {
    const owner = await admin();
    const a = await login(owner.email, 'mot-de-passe-admin', meta);
    const b = await login(owner.email, 'mot-de-passe-admin', meta);
    await expect(
      changeOwnPassword(owner.id, 'faux', 'nouveau-mot-de-passe', sessionTokenHash(a.token)),
    ).rejects.toThrow('Current password is incorrect');
    await changeOwnPassword(
      owner.id,
      'mot-de-passe-admin',
      'nouveau-mot-de-passe',
      sessionTokenHash(a.token),
    );
    expect(sessionUser(sessionTokenHash(a.token))).not.toBeNull();
    expect(sessionUser(sessionTokenHash(b.token))).toBeNull();
    await expect(login(owner.email, 'nouveau-mot-de-passe', meta)).resolves.toBeTruthy();
  });

  it('always keeps one active administrator', async () => {
    const owner = await admin();
    expect(() => updateAccount(owner.id, { role: 'sales' })).toThrow(
      'At least one active administrator',
    );
    expect(() => updateAccount(owner.id, { active: false })).toThrow(
      'At least one active administrator',
    );
    await createAccount({
      name: 'Bob',
      email: 'bob@exemple.fr',
      role: 'admin',
      password: 'mot-de-passe-bob',
    });
    expect(() => updateAccount(owner.id, { role: 'sales' })).not.toThrow();
  });

  it('refuses two accounts with the same email', async () => {
    await admin();
    await expect(
      createAccount({
        name: 'Copie',
        email: 'ADMIN@exemple.fr',
        role: 'sales',
        password: 'mot-de-passe-copie',
      }),
    ).rejects.toThrow('already exists');
  });
});

describe('a salesperson’s rights', () => {
  it('only sees and touches their own clients and searches', async () => {
    const owner = await admin();
    const created = await createAccount({
      name: 'Léa',
      email: 'lea@exemple.fr',
      role: 'sales',
      password: 'mot-de-passe-lea',
    });
    const sales: CurrentUser = toCurrentUser(findUserByEmail('lea@exemple.fr')!);
    const lead = (name: string) =>
      insertLead({
        name,
        website: null,
        email: null,
        phone: null,
        city: null,
        notes: null,
        source: 'manual',
      });

    const adminLead = runAsUser(owner, () => lead('Admin'));
    const salesLead = runAsUser(sales, () => lead('Léa'));
    expect(getLeadRow(salesLead).assigned_user_id).toBe(created.account.id);

    runAsUser(sales, () => {
      expect(() => assertLeadAccess(salesLead)).not.toThrow();
      expect(() => assertLeadAccess(adminLead)).toThrow('Client not found');
      expect(() => assertLeadsAccess([salesLead, adminLead])).toThrow();
      expect(() => assertLeadAccess(999_999)).toThrow();
    });
    runAsUser(owner, () => {
      expect(() => assertLeadsAccess([salesLead, adminLead])).not.toThrow();
    });
    expect(listLeads({ assignedTo: sales.id }).map((row) => row.id)).toEqual([salesLead]);
    expect(listLeads({ assignedTo: 'none' })).toEqual([]);
  });

  it('attributes the call to the account that logs it', async () => {
    const owner = await admin();
    const leadId = runAsUser(owner, () =>
      insertLead({
        name: 'S',
        website: null,
        email: null,
        phone: null,
        city: null,
        notes: null,
        source: 'manual',
      }),
    );
    runAsUser(owner, () => addCall(leadId, 'other', 'note'));
    const call = db().select().from(callLogs).where(eq(callLogs.lead_id, leadId)).get()!;
    expect(call.user_id).toBe(owner.id);
  });
});
