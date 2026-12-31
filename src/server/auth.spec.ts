import { describe, expect, it } from 'vitest';

import {
  clearSessionCookie,
  generatePassword,
  hashPassword,
  MIN_PASSWORD_LENGTH,
  newSessionToken,
  passwordProblem,
  readCookie,
  serializeSessionCookie,
  sessionCookieName,
  sessionTokenHash,
  verifyPassword,
} from './auth.js';

describe('hashPassword / verifyPassword', () => {
  it('vérifie le bon mot de passe et refuse les autres', async () => {
    const hash = await hashPassword('un-long-mot-de-passe');
    expect(hash.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(await verifyPassword('un-long-mot-de-passe', hash)).toBe(true);
    expect(await verifyPassword('un-long-mot-de-passE', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('tire un sel différent à chaque fois', async () => {
    const [a, b] = await Promise.all([
      hashPassword('même-mot-de-passe'),
      hashPassword('même-mot-de-passe'),
    ]);
    expect(a).not.toBe(b);
  });

  it('refuse une empreinte illisible ou aux paramètres démesurés', async () => {
    expect(await verifyPassword('x', 'n’importe quoi')).toBe(false);
    expect(await verifyPassword('x', 'bcrypt$1$2$3$4$5')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$999999999$8$1$c2Fs$a2V5')).toBe(false);
  });

  it('normalise les caractères composés (NFKC)', async () => {
    const hash = await hashPassword('mot-de-passe-\u00e9t\u00e9');
    expect(await verifyPassword('mot-de-passe-e\u0301te\u0301', hash)).toBe(true);
  });
});

describe('passwordProblem / generatePassword', () => {
  it('exige 12 caractères au moins', () => {
    expect(passwordProblem('a'.repeat(MIN_PASSWORD_LENGTH - 1))).toContain('trop court');
    expect(passwordProblem('a'.repeat(MIN_PASSWORD_LENGTH))).toBeNull();
    expect(passwordProblem('a'.repeat(201))).toContain('trop long');
  });

  it('génère des mots de passe valables et différents', () => {
    const a = generatePassword();
    expect(passwordProblem(a)).toBeNull();
    expect(a).not.toBe(generatePassword());
  });
});

describe('cookie de session', () => {
  it('est HttpOnly, SameSite=Lax, et Secure avec le préfixe __Host- derrière HTTPS', () => {
    const token = newSessionToken();
    const secure = serializeSessionCookie(token, { secure: true, maxAgeMs: 60_000 });
    expect(secure).toBe(
      `__Host-decroche_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=60; Secure`,
    );
    const local = serializeSessionCookie(token, { secure: false, maxAgeMs: 60_000 });
    expect(local).not.toContain('Secure');
    expect(local.startsWith('decroche_session=')).toBe(true);
    expect(clearSessionCookie(false)).toContain('Max-Age=0');
  });

  it('lit le jeton et ignore une valeur malformée', () => {
    const token = newSessionToken();
    const name = sessionCookieName(false);
    expect(readCookie(`a=1; ${name}=${token}; b=2`, name)).toBe(token);
    expect(readCookie(`${name}=court`, name)).toBeNull();
    expect(readCookie(`${name}=${token};x`, name)).toBe(token);
    expect(readCookie(undefined, name)).toBeNull();
    expect(readCookie(`autre=${token}`, name)).toBeNull();
  });

  it('n’enregistre que l’empreinte du jeton', () => {
    const token = newSessionToken();
    expect(sessionTokenHash(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(sessionTokenHash(token)).toBe(sessionTokenHash(token));
    expect(sessionTokenHash(token)).not.toContain(token);
  });
});
