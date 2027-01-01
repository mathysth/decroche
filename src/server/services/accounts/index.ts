/** The tool's accounts: sign-in, sessions, account management by the admin, bootstrapping the first admin. */
import { setTimeout as delay } from 'node:timers/promises';

import { eq } from 'drizzle-orm';
import { z } from 'zod';

import type { AccountPasswordResult, CurrentUser, UserRole } from '../../../shared/accounts.js';
import {
  decoyPasswordHash,
  generatePassword,
  hashPassword,
  newSessionToken,
  normalizeAccountEmail,
  passwordProblem,
  sessionTokenHash,
  verifyPassword,
} from '../../auth.js';
import { isExposed, type AppConfig } from '../../config.js';
import { db, transaction } from '../../db/index.js';
import { users } from '../../db/schema/index.js';
import { ConflictError } from '../../lib/errors.js';
import { BadRequestError, TooManyAttemptsError, UnauthorizedError } from '../../routes/http.js';
import { AttemptLimiter, Slots } from './attempts.js';
import {
  accountView,
  activeAdminCount,
  attributeExistingRows,
  countUsers,
  deleteSession,
  deleteUserSessions,
  findUserByEmail,
  getUserRow,
  insertSession,
  insertUser,
  toCurrentUser,
  updateUser,
} from './store.js';

/** Attempts tolerated for the same e-mail, across all IP addresses, before slowing down the next ones */
export const EMAIL_SLOWDOWN_AFTER = 50;
export const EMAIL_SLOWDOWN_MS = 2_000;

const ipAttempts = new AttemptLimiter();
/** Never blocks, slows down: otherwise anyone could lock an admin out by getting it wrong in their place */
const emailAttempts = new AttemptLimiter({ max: EMAIL_SLOWDOWN_AFTER });
/** Wrong current password when changing it: same limit, per account */
const ownPasswordAttempts = new AttemptLimiter();
/** Simultaneous scrypt computations: two of Node's four threads, to let files and DNS make progress */
const passwordChecks = new Slots(2, 100);

/** Limiters reset (specs) */
export function resetLoginLimits(): void {
  for (const limiter of [ipAttempts, emailAttempts, ownPasswordAttempts]) limiter.clear();
}

/**
 * Counts an attempt then compares the password; if no computation is possible (server overwhelmed), the attempt is
 * given back
 */
async function checkPassword(
  limiter: AttemptLimiter,
  key: string,
  check: () => Promise<boolean>,
): Promise<boolean> {
  const wait = limiter.take(key);
  if (wait > 0) throw new TooManyAttemptsError(wait);
  let ok: boolean | null = null;
  try {
    ok = await passwordChecks.run(check);
  } finally {
    if (ok === null) limiter.giveBack(key);
  }
  if (ok === null) throw new TooManyAttemptsError(5);
  return ok;
}

function assertPassword(password: string): void {
  const problem = passwordProblem(password);
  if (problem) throw new BadRequestError(problem);
}

export interface OpenedSession {
  user: CurrentUser;
  /** Token to set in the cookie; only its hash is in the database */
  token: string;
}

function openSession(userId: number, meta: { ip: string; userAgent: string | null }): string {
  const token = newSessionToken();
  insertSession({
    tokenHash: sessionTokenHash(token),
    userId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  updateUser(userId, { last_login_at: new Date().toISOString() });
  return token;
}

/**
 * Sign-in with e-mail and password. 10 failures in 15 minutes block the IP address, and therefore the e-mail + IP pair
 * too; beyond 50 for the same e-mail (even an unknown one), every attempt waits. Same message and same computation time
 * for an unknown e-mail, a disabled account or a wrong password.
 */
export async function login(
  email: string,
  password: string,
  meta: { ip: string; userAgent: string | null },
): Promise<OpenedSession> {
  const emailKey = normalizeAccountEmail(email);
  const row = findUserByEmail(emailKey);
  const ok = await checkPassword(ipAttempts, meta.ip, async () =>
    verifyPassword(password, row?.password_hash ?? (await decoyPasswordHash())),
  );
  if (emailAttempts.take(emailKey) > 0) await delay(EMAIL_SLOWDOWN_MS);
  // Read again: the account may have changed during the computation (disabled, password reset, database restored)
  const account = findUserByEmail(emailKey);
  if (
    !ok ||
    !row ||
    !account ||
    account.id !== row.id ||
    account.password_hash !== row.password_hash ||
    account.active !== 1
  )
    throw new UnauthorizedError('Incorrect email or password.');
  ipAttempts.giveBack(meta.ip);
  emailAttempts.reset(emailKey);
  return { user: toCurrentUser(account), token: openSession(account.id, meta) };
}

export function logout(token: string | null): void {
  if (token) deleteSession(sessionTokenHash(token));
}

// ---- First administrator --------------------------------------------------------------------------------------

/**
 * Creates the first admin if the database has no account (checked in the same transaction) and assigns the existing
 * data to them
 */
async function createFirstAdmin(input: {
  name: string;
  email: string;
  password: string;
}): Promise<number | null> {
  const passwordHash = await hashPassword(input.password);
  return transaction(() => {
    if (countUsers() > 0) return null;
    const id = insertUser({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'admin',
    });
    attributeExistingRows(id);
    return id;
  });
}

const EmailSchema = z.string().trim().toLowerCase().email().max(254);

/**
 * On startup (and after a restore): with no account at all, creates the first admin from the ADMIN_EMAIL +
 * ADMIN_PASSWORD secrets. Never a hardcoded default account. Exposed with no account or secret: refused (the server
 * does not start). Locally: the sign-in page offers to create the first admin.
 */
export async function bootstrapAccounts(
  appConfig: Pick<AppConfig, 'bootstrapAdmin' | 'production' | 'host'>,
  log: (message: string) => void,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { email, password, name } = appConfig.bootstrapAdmin;
  if (countUsers() > 0) {
    if (password) log('Accounts already exist: ADMIN_PASSWORD is ignored (you can remove it).');
    return { ok: true };
  }
  if (!password) {
    if (isExposed(appConfig))
      return {
        ok: false,
        message:
          'No account: set ADMIN_EMAIL and ADMIN_PASSWORD. Startup refused outside 127.0.0.1.',
      };
    log('No account: open the tool to create the first administrator account.');
    return { ok: true };
  }
  const problem = passwordProblem(password);
  if (problem) return { ok: false, message: `ADMIN_PASSWORD refused: ${problem}` };
  const parsedEmail = EmailSchema.safeParse(email);
  if (!parsedEmail.success)
    return { ok: false, message: 'ADMIN_EMAIL is not a valid email address.' };
  const id = await createFirstAdmin({
    name: name?.slice(0, 120) || 'Administrator',
    email: parsedEmail.data,
    password,
  });
  if (id !== null) {
    log(
      `First administrator account created: ${parsedEmail.data} (password: ADMIN_PASSWORD). The existing clients and history are assigned to it.`,
    );
  }
  return { ok: true };
}

/** Creating the first admin from the sign-in page: only locally and as long as no account exists */
export function setupAllowed(appConfig: Pick<AppConfig, 'production' | 'host'>): boolean {
  return !isExposed(appConfig) && countUsers() === 0;
}

export async function setupFirstAdmin(
  appConfig: Pick<AppConfig, 'production' | 'host'>,
  input: { name: string; email: string; password: string },
  meta: { ip: string; userAgent: string | null },
): Promise<OpenedSession> {
  if (!setupAllowed(appConfig)) throw new ConflictError('The first account already exists.');
  assertPassword(input.password);
  const id = await createFirstAdmin(input);
  if (id === null) throw new ConflictError('The first account already exists.');
  return { user: toCurrentUser(getUserRow(id)), token: openSession(id, meta) };
}

// ---- Account management (admin) ---------------------------------------------------------------------------------

export async function createAccount(input: {
  name: string;
  email: string;
  role: UserRole;
  password: string | null;
}): Promise<AccountPasswordResult> {
  const generated = input.password ? null : generatePassword();
  const password = input.password ?? generated!;
  assertPassword(password);
  const id = insertUser({
    name: input.name,
    email: input.email,
    role: input.role,
    passwordHash: await hashPassword(password),
  });
  return { account: accountView(id), generatedPassword: generated };
}

/** New password chosen by the admin (or generated): all of the account's sessions are closed */
export async function resetPassword(
  id: number,
  password: string | null,
): Promise<AccountPasswordResult> {
  getUserRow(id);
  const generated = password ? null : generatePassword();
  const next = password ?? generated!;
  assertPassword(next);
  updateUser(id, { password_hash: await hashPassword(next) });
  deleteUserSessions(id);
  return { account: accountView(id), generatedPassword: generated };
}

/** Role, name, activation; the last active admin can be neither demoted nor disabled */
export function updateAccount(
  id: number,
  fields: { name?: string; role?: UserRole; active?: boolean },
): void {
  const row = getUserRow(id);
  const losesAdmin =
    row.role === 'admin' &&
    row.active === 1 &&
    ((fields.role !== undefined && fields.role !== 'admin') || fields.active === false);
  if (losesAdmin && activeAdminCount() <= 1)
    throw new ConflictError('At least one active administrator must remain.');
  updateUser(id, {
    name: fields.name?.trim(),
    role: fields.role,
    active: fields.active === undefined ? undefined : fields.active ? 1 : 0,
  });
  if (fields.active === false) deleteUserSessions(id);
}

/** Each account changes its own password; its other sessions are closed */
export async function changeOwnPassword(
  userId: number,
  currentPassword: string,
  nextPassword: string,
  keepTokenHash: string | null,
): Promise<void> {
  const key = String(userId);
  const { password_hash: currentHash } = getUserRow(userId);
  const ok = await checkPassword(ownPasswordAttempts, key, () =>
    verifyPassword(currentPassword, currentHash),
  );
  if (!ok) throw new BadRequestError('Current password is incorrect.');
  ownPasswordAttempts.reset(key);
  assertPassword(nextPassword);
  const nextHash = await hashPassword(nextPassword);
  // Reset by an admin during the computation: the admin's choice stands
  if (getUserRow(userId).password_hash !== currentHash)
    throw new BadRequestError('Current password is incorrect.');
  updateUser(userId, { password_hash: nextHash });
  deleteUserSessions(userId, keepTokenHash);
}

/** Active account that can receive leads */
export function assertAssignableUser(id: number): void {
  const row = db().select({ active: users.active }).from(users).where(eq(users.id, id)).get();
  if (!row) throw new BadRequestError('Unknown account.');
  if (row.active !== 1) throw new BadRequestError('This account is deactivated.');
}
