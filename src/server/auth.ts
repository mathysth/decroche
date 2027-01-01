/**
 * Building blocks of account authentication, without database access: passwords (scrypt), session tokens, cookie, limit
 * on failed attempts. Accounts and sessions are in services/accounts.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

import type { Request } from 'express';

/** Failed attempts tolerated per key (IP address or email) before blocking, and length of the window */
export const MAX_FAILURES = 10;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;
/** Minimum password length (accounts and bootstrap secrets) */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

// ---- Passwords -----------------------------------------------------------------------------------------------

/** Scrypt parameters: N = 2^15, r = 8, p = 1 (≈ 32 MB and a few tens of ms per computation) */
const SCRYPT = { N: 32_768, r: 8, p: 1, keyLength: 64, maxmem: 64 * 1024 * 1024 };

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

/** Hash “scrypt$N$r$p$salt$key” (base64url), random 16-byte salt specific to the account */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT.keyLength, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT.maxmem,
  });
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

/** Compares in constant time; an unreadable hash matches nothing */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (!N || !r || !p || N > 1_048_576 || r > 32 || p > 16) return false;
  const salt = Buffer.from(parts[4] ?? '', 'base64url');
  const expected = Buffer.from(parts[5] ?? '', 'base64url');
  if (salt.length === 0 || expected.length === 0) return false;
  const key = await scryptAsync(password, salt, expected.length, {
    N,
    r,
    p,
    maxmem: Math.max(SCRYPT.maxmem, 256 * N * r),
  });
  return timingSafeEqual(key, expected);
}

/**
 * Hash computed once and compared when the email is unknown: the response takes as long as with an existing account
 * (addresses cannot be discovered through response time)
 */
let decoyHash: Promise<string> | null = null;
export function decoyPasswordHash(): Promise<string> {
  decoyHash ??= hashPassword(randomBytes(24).toString('base64url'));
  return decoyHash;
}

/** Problem with a new password, or null if it is fine */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Mot de passe trop court : ${MIN_PASSWORD_LENGTH} caractères au moins.`;
  if (password.length > MAX_PASSWORD_LENGTH)
    return `Mot de passe trop long : ${MAX_PASSWORD_LENGTH} caractères au plus.`;
  return null;
}

/** Generated password (shown only once): 18 random bytes, 24 base64url characters */
export function generatePassword(): string {
  return randomBytes(18).toString('base64url');
}

export function normalizeAccountEmail(email: string): string {
  return email.trim().toLowerCase();
}

// ---- Sessions ----------------------------------------------------------------------------------------------------

/** Lifetime of an inactive session: each visit extends it (sliding) */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Extension written at most once an hour, not on every request */
export const SESSION_TOUCH_MS = 60 * 60 * 1000;

/** Token sent to the browser (32 random bytes); only its SHA-256 hash is stored */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sessionTokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Cookie name: `__Host-` prefix when it is Secure (HTTPS behind Caddy). The browser then refuses it without Secure,
 * with a Domain or another Path, which prevents a neighboring subdomain from setting it.
 */
export function sessionCookieName(secure: boolean): string {
  return secure ? '__Host-decroche_session' : 'decroche_session';
}

export function serializeSessionCookie(
  token: string,
  options: { secure: boolean; maxAgeMs: number },
): string {
  return [
    `${sessionCookieName(options.secure)}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeMs / 1000))}`,
    ...(options.secure ? ['Secure'] : []),
  ].join('; ');
}

export function clearSessionCookie(secure: boolean): string {
  return serializeSessionCookie('', { secure, maxAgeMs: 0 });
}

/** Value of a cookie from the Cookie header */
export function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) {
      const value = part.slice(separator + 1).trim();
      return /^[A-Za-z0-9_-]{20,100}$/.test(value) ? value : null;
    }
  }
  return null;
}

// ---- Requests ----------------------------------------------------------------------------------------------------

/** Visitor address: behind Caddy, X-Forwarded-For only contains the real IP (header_up {client_ip}) */
export function clientAddress(req: Request, trustProxy: boolean): string {
  const forwarded = trustProxy ? req.get('x-forwarded-for')?.split(',')[0]?.trim() : undefined;
  return forwarded || req.socket.remoteAddress || 'inconnue';
}
