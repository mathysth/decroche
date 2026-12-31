/**
 * Comptes, sessions et droits, sur une vraie base SQLite dans un dossier temporaire.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  // Avant le chargement de config.ts : base jetable, jamais celle de ~/.decroche
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'decroche-accounts-'));
});

import type { CurrentUser } from '../../../shared/accounts.js';
import { SESSION_TOUCH_MS, SESSION_TTL_MS, sessionTokenHash } from '../../auth.js';
import { db } from '../../db/index.js';
import { addCall, getLeadRow, insertLead, listLeads } from '../../db/leads.js';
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
  db().exec(
    'DELETE FROM sessions; DELETE FROM call_logs; DELETE FROM lead_events; DELETE FROM leads; DELETE FROM users;',
  );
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
  it('refuse de démarrer en ligne sans compte ni secret', async () => {
    const result = await bootstrapAccounts({ ...exposed, bootstrapAdmin: noSecrets }, log);
    expect(result.ok).toBe(false);
    expect(countUsers()).toBe(0);
  });

  it('en local sans secret : aucun compte créé, la page de connexion propose la création', async () => {
    const result = await bootstrapAccounts({ ...local, bootstrapAdmin: noSecrets }, log);
    expect(result.ok).toBe(true);
    expect(countUsers()).toBe(0);
    expect(setupAllowed(local)).toBe(true);
    expect(setupAllowed(exposed)).toBe(false);
  });

  it('refuse un mot de passe d’amorçage trop court', async () => {
    const result = await bootstrapAccounts(
      { ...exposed, bootstrapAdmin: { ...noSecrets, password: 'court' } },
      log,
    );
    expect(result.ok).toBe(false);
  });

  it('crée le premier admin et lui attribue l’existant', async () => {
    const leadId = insertLead({
      name: 'Studio',
      website: null,
      email: null,
      phone: null,
      city: null,
      notes: null,
      source: 'manuel',
    });
    addCall(leadId, 'autre', null);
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
    const call = db().prepare('SELECT user_id FROM call_logs WHERE lead_id = ?').get(leadId) as {
      user_id: number;
    };
    expect(call.user_id).toBe(row.id);
    await expect(login(FIRST_ADMIN, 'mot-de-passe-admin', meta)).resolves.toBeTruthy();
  });

  it('ignore les secrets quand des comptes existent', async () => {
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

describe('login et sessions', () => {
  it('ouvre une session avec le bon mot de passe, e-mail insensible à la casse', async () => {
    await admin();
    const session = await login(' Admin@Exemple.FR ', 'mot-de-passe-admin', meta);
    expect(session.user.email).toBe('admin@exemple.fr');
    expect(sessionUser(sessionTokenHash(session.token))?.user.id).toBe(session.user.id);
  });

  it('même erreur pour un e-mail inconnu, un mauvais mot de passe ou un compte désactivé', async () => {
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

  it('ne laisse personne bloquer un admin en se trompant à sa place', async () => {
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

  it('ralentit, sans bloquer, un e-mail essayé depuis beaucoup d’adresses', async () => {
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

  it('compte les essais lancés en même temps', async () => {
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

  it('ne compte pas les connexions réussies', async () => {
    const owner = await admin();
    for (let i = 0; i < 12; i += 1)
      await expect(login(owner.email, 'mot-de-passe-admin', meta)).resolves.toBeTruthy();
  }, 30_000);

  it('refuse un compte désactivé pendant le calcul', async () => {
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

  it('bloque une adresse IP après 10 échecs, quel que soit l’e-mail', async () => {
    const owner = await admin();
    for (let i = 0; i < 10; i += 1)
      await expect(login(`x${i}@exemple.fr`, 'faux', meta)).rejects.toThrow(UnauthorizedError);
    await expect(login(owner.email, 'mot-de-passe-admin', meta)).rejects.toThrow(
      TooManyAttemptsError,
    );
  });

  it('expire après 30 jours sans visite et se prolonge à chaque visite', async () => {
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

  it('désactiver un compte ou réinitialiser son mot de passe ferme ses sessions', async () => {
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

  it('changer son mot de passe garde la session en cours et ferme les autres', async () => {
    const owner = await admin();
    const a = await login(owner.email, 'mot-de-passe-admin', meta);
    const b = await login(owner.email, 'mot-de-passe-admin', meta);
    await expect(
      changeOwnPassword(owner.id, 'faux', 'nouveau-mot-de-passe', sessionTokenHash(a.token)),
    ).rejects.toThrow('Mot de passe actuel incorrect');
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

  it('garde toujours un administrateur actif', async () => {
    const owner = await admin();
    expect(() => updateAccount(owner.id, { role: 'sales' })).toThrow('au moins un administrateur');
    expect(() => updateAccount(owner.id, { active: false })).toThrow('au moins un administrateur');
    await createAccount({
      name: 'Bob',
      email: 'bob@exemple.fr',
      role: 'admin',
      password: 'mot-de-passe-bob',
    });
    expect(() => updateAccount(owner.id, { role: 'sales' })).not.toThrow();
  });

  it('refuse deux comptes avec le même e-mail', async () => {
    await admin();
    await expect(
      createAccount({
        name: 'Copie',
        email: 'ADMIN@exemple.fr',
        role: 'sales',
        password: 'mot-de-passe-copie',
      }),
    ).rejects.toThrow('existe déjà');
  });
});

describe('droits d’un commercial', () => {
  it('ne voit et ne touche que ses prospects et ses recherches', async () => {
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
        source: 'manuel',
      });

    const adminLead = runAsUser(owner, () => lead('Admin'));
    const salesLead = runAsUser(sales, () => lead('Léa'));
    expect(getLeadRow(salesLead).assigned_user_id).toBe(created.account.id);

    runAsUser(sales, () => {
      expect(() => assertLeadAccess(salesLead)).not.toThrow();
      expect(() => assertLeadAccess(adminLead)).toThrow('Client introuvable');
      expect(() => assertLeadsAccess([salesLead, adminLead])).toThrow();
      expect(() => assertLeadAccess(999_999)).toThrow();
    });
    runAsUser(owner, () => {
      expect(() => assertLeadsAccess([salesLead, adminLead])).not.toThrow();
    });
    expect(listLeads({ assignedTo: sales.id }).map((row) => row.id)).toEqual([salesLead]);
    expect(listLeads({ assignedTo: 'none' })).toEqual([]);
  });

  it('attribue l’appel au compte qui le note', async () => {
    const owner = await admin();
    const leadId = runAsUser(owner, () =>
      insertLead({
        name: 'S',
        website: null,
        email: null,
        phone: null,
        city: null,
        notes: null,
        source: 'manuel',
      }),
    );
    runAsUser(owner, () => addCall(leadId, 'autre', 'note'));
    const call = db().prepare('SELECT user_id FROM call_logs WHERE lead_id = ?').get(leadId) as {
      user_id: number;
    };
    expect(call.user_id).toBe(owner.id);
  });
});
