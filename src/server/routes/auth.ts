/**
 * Sign-in:
 *
 * - GET  /api/auth/state     → AuthState (readable without a session: the sign-in page knows whether an admin must be
 *   created)
 * - POST /api/auth/login     { email, password } → CurrentUser and session cookie
 * - POST /api/auth/setup     { name, email, password }: first admin, locally and with no account at all only
 * - POST /api/auth/logout
 * - GET  /api/auth/me        → CurrentUser (401 without a session)
 * - POST /api/auth/password  { currentPassword, newPassword }: your own password
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import type { AuthState } from '../../shared/accounts.js';
import {
  clearSessionCookie,
  clientAddress,
  MAX_PASSWORD_LENGTH,
  readCookie,
  serializeSessionCookie,
  sessionCookieName,
  SESSION_TTL_MS,
  sessionTokenHash,
} from '../auth.js';
import { config } from '../config.js';
import {
  changeOwnPassword,
  login,
  logout,
  setupAllowed,
  setupFirstAdmin,
  type OpenedSession,
} from '../services/accounts/index.js';
import { currentUser } from '../services/accounts/context.js';
import { parseBody, UnauthorizedError } from './http.js';

/** Session token from the cookie (both names: behind HTTPS or locally) */
export function sessionToken(req: Request): string | null {
  return (
    readCookie(req.headers.cookie, sessionCookieName(true)) ??
    readCookie(req.headers.cookie, sessionCookieName(false))
  );
}

export function setSessionCookie(res: Response, token: string): void {
  res.append(
    'Set-Cookie',
    serializeSessionCookie(token, { secure: config.secureCookies, maxAgeMs: SESSION_TTL_MS }),
  );
}

function requestMeta(req: Request) {
  return {
    ip: clientAddress(req, config.trustProxy),
    userAgent: req.get('user-agent') ?? null,
  };
}

function opened(res: Response, session: OpenedSession): void {
  setSessionCookie(res, session.token);
  res.setHeader('Cache-Control', 'no-store');
  res.json(session.user);
}

const Password = z.string().min(1, 'Mot de passe obligatoire').max(MAX_PASSWORD_LENGTH);

/** Routes readable without a session */
export const publicAuthRouter = Router();

publicAuthRouter.get('/state', (_req, res) => {
  const state: AuthState = { user: currentUser(), setupAllowed: setupAllowed(config) };
  res.setHeader('Cache-Control', 'no-store');
  res.json(state);
});

publicAuthRouter.post('/login', async (req, res) => {
  const body = parseBody(
    z.object({
      email: z.string().trim().min(1, 'E-mail obligatoire').max(254),
      password: Password,
    }),
    req.body,
  );
  opened(res, await login(body.email, body.password, requestMeta(req)));
});

publicAuthRouter.post('/setup', async (req, res) => {
  const body = parseBody(
    z.object({
      name: z.string().trim().min(1, 'Nom obligatoire').max(120),
      email: z.string().trim().toLowerCase().email('Adresse invalide').max(254),
      password: Password,
    }),
    req.body,
  );
  opened(res, await setupFirstAdmin(config, body, requestMeta(req)));
});

publicAuthRouter.post('/logout', (req, res) => {
  logout(sessionToken(req));
  res.append('Set-Cookie', clearSessionCookie(config.secureCookies));
  res.json({ ok: true });
});

/** Routes of the signed-in account */
export const authRouter = Router();

authRouter.get('/me', (_req, res) => {
  const user = currentUser();
  if (!user) throw new UnauthorizedError();
  res.setHeader('Cache-Control', 'no-store');
  res.json(user);
});

authRouter.post('/password', async (req, res) => {
  const user = currentUser();
  if (!user) throw new UnauthorizedError();
  const body = parseBody(z.object({ currentPassword: Password, newPassword: Password }), req.body);
  const token = sessionToken(req);
  await changeOwnPassword(
    user.id,
    body.currentPassword,
    body.newPassword,
    token ? sessionTokenHash(token) : null,
  );
  res.json({ ok: true });
});
