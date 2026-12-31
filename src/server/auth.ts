/**
 * Briques de l'authentification par comptes, sans accès à la base : mots de passe (scrypt), jetons de
 * session, cookie, limite des essais ratés. Les comptes et les sessions sont dans services/accounts.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

import type { Request } from 'express';

/** Essais ratés tolérés par clé (adresse IP ou e-mail) avant blocage, et durée de la fenêtre */
export const MAX_FAILURES = 10;
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;
/** Longueur minimale d'un mot de passe (comptes et secrets d'amorçage) */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

// ---- Mots de passe -----------------------------------------------------------------------------------------------

/** Paramètres scrypt : N = 2^15, r = 8, p = 1 (≈ 32 Mo et quelques dizaines de ms par calcul) */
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

/** Empreinte « scrypt$N$r$p$sel$clé » (base64url), sel aléatoire de 16 octets propre au compte */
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

/** Compare en temps constant ; une empreinte illisible ne correspond à rien */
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
 * Empreinte calculée une fois et comparée quand l'e-mail est inconnu : la réponse prend le même temps qu'avec un
 * compte existant (pas de découverte des adresses par le temps de réponse)
 */
let decoyHash: Promise<string> | null = null;
export function decoyPasswordHash(): Promise<string> {
  decoyHash ??= hashPassword(randomBytes(24).toString('base64url'));
  return decoyHash;
}

/** Problème d'un nouveau mot de passe, ou null s'il convient */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Mot de passe trop court : ${MIN_PASSWORD_LENGTH} caractères au moins.`;
  if (password.length > MAX_PASSWORD_LENGTH)
    return `Mot de passe trop long : ${MAX_PASSWORD_LENGTH} caractères au plus.`;
  return null;
}

/** Mot de passe généré (affiché une seule fois) : 18 octets aléatoires, 24 caractères base64url */
export function generatePassword(): string {
  return randomBytes(18).toString('base64url');
}

export function normalizeAccountEmail(email: string): string {
  return email.trim().toLowerCase();
}

// ---- Sessions ----------------------------------------------------------------------------------------------------

/** Durée d'une session sans activité : chaque visite la prolonge (glissante) */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Prolongation écrite au plus une fois par heure, pas à chaque requête */
export const SESSION_TOUCH_MS = 60 * 60 * 1000;

/** Jeton envoyé au navigateur (32 octets aléatoires) ; seule son empreinte SHA-256 est enregistrée */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sessionTokenHash(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Nom du cookie : préfixe `__Host-` quand il est Secure (HTTPS derrière Caddy) — le navigateur le refuse alors sans
 * Secure, avec un Domain ou un autre Path, ce qui empêche un sous-domaine voisin de le poser.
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

/** Valeur d'un cookie de l'en-tête Cookie */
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

// ---- Requêtes ----------------------------------------------------------------------------------------------------

/** Adresse du visiteur : derrière Caddy, X-Forwarded-For ne contient que l'IP réelle (header_up {client_ip}) */
export function clientAddress(req: Request, trustProxy: boolean): string {
  const forwarded = trustProxy ? req.get('x-forwarded-for')?.split(',')[0]?.trim() : undefined;
  return forwarded || req.socket.remoteAddress || 'inconnue';
}
