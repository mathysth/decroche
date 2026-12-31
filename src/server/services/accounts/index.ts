/**
 * Comptes de l'outil : connexion, sessions, gestion des comptes par l'admin, amorçage du premier admin.
 */
import { setTimeout as delay } from 'node:timers/promises';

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

/** Essais tolérés pour un même e-mail, toutes adresses IP confondues, avant de ralentir les suivants */
export const EMAIL_SLOWDOWN_AFTER = 50;
export const EMAIL_SLOWDOWN_MS = 2_000;

const ipAttempts = new AttemptLimiter();
/** Ne bloque jamais, ralentit : sinon n'importe qui fermerait la porte à un admin en se trompant à sa place */
const emailAttempts = new AttemptLimiter({ max: EMAIL_SLOWDOWN_AFTER });
/** Mot de passe actuel faux en le changeant : même limite, par compte */
const ownPasswordAttempts = new AttemptLimiter();
/** Calculs scrypt simultanés : deux des quatre fils de Node, pour laisser les fichiers et le DNS avancer */
const passwordChecks = new Slots(2, 100);

/** Limiteurs remis à zéro (specs) */
export function resetLoginLimits(): void {
  for (const limiter of [ipAttempts, emailAttempts, ownPasswordAttempts]) limiter.clear();
}

/** Compte un essai puis compare le mot de passe ; sans calcul possible (serveur débordé), l'essai est rendu */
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
  /** Jeton à poser dans le cookie ; seule son empreinte est en base */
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
 * Connexion par e-mail et mot de passe. 10 échecs en 15 minutes bloquent l'adresse IP, donc aussi le couple e-mail + IP ;
 * au-delà de 50 pour un même e-mail (même inconnu), chaque essai attend. Même message et même temps de calcul pour un
 * e-mail inconnu, un compte désactivé ou un mauvais mot de passe.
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
  // Relu : le compte a pu changer pendant le calcul (désactivé, mot de passe réinitialisé, base restaurée)
  const account = findUserByEmail(emailKey);
  if (
    !ok ||
    !row ||
    !account ||
    account.id !== row.id ||
    account.password_hash !== row.password_hash ||
    account.active !== 1
  )
    throw new UnauthorizedError('E-mail ou mot de passe incorrect.');
  ipAttempts.giveBack(meta.ip);
  emailAttempts.reset(emailKey);
  return { user: toCurrentUser(account), token: openSession(account.id, meta) };
}

export function logout(token: string | null): void {
  if (token) deleteSession(sessionTokenHash(token));
}

// ---- Premier administrateur --------------------------------------------------------------------------------------

/** Crée le premier admin si la base n'a aucun compte (vérifié dans la même transaction) et lui attribue l'existant */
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
 * Au démarrage (et après une restauration) : sans aucun compte, crée le premier admin depuis les secrets
 * ADMIN_EMAIL + ADMIN_PASSWORD. Jamais de compte par défaut codé en dur.
 * Exposé sans compte ni secret : refus (le serveur ne démarre pas). En local : la page de connexion propose de créer
 * le premier admin.
 */
export async function bootstrapAccounts(
  appConfig: Pick<AppConfig, 'bootstrapAdmin' | 'production' | 'host'>,
  log: (message: string) => void,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { email, password, name } = appConfig.bootstrapAdmin;
  if (countUsers() > 0) {
    if (password) log('Des comptes existent : ADMIN_PASSWORD est ignoré (tu peux le retirer).');
    return { ok: true };
  }
  if (!password) {
    if (isExposed(appConfig))
      return {
        ok: false,
        message:
          'Aucun compte : renseigne ADMIN_EMAIL et ADMIN_PASSWORD. Démarrage refusé hors de 127.0.0.1.',
      };
    log('Aucun compte : ouvre l’outil pour créer le premier compte administrateur.');
    return { ok: true };
  }
  const problem = passwordProblem(password);
  if (problem) return { ok: false, message: `ADMIN_PASSWORD refusé : ${problem}` };
  const parsedEmail = EmailSchema.safeParse(email);
  if (!parsedEmail.success)
    return { ok: false, message: 'ADMIN_EMAIL n’est pas une adresse e-mail valable.' };
  const id = await createFirstAdmin({
    name: name?.slice(0, 120) || 'Administrateur',
    email: parsedEmail.data,
    password,
  });
  if (id !== null) {
    log(
      `Premier compte administrateur créé : ${parsedEmail.data} (mot de passe : ADMIN_PASSWORD). Les prospects et l’historique existants lui sont attribués.`,
    );
  }
  return { ok: true };
}

/** Création du premier admin depuis la page de connexion : seulement en local et tant qu'aucun compte n'existe */
export function setupAllowed(appConfig: Pick<AppConfig, 'production' | 'host'>): boolean {
  return !isExposed(appConfig) && countUsers() === 0;
}

export async function setupFirstAdmin(
  appConfig: Pick<AppConfig, 'production' | 'host'>,
  input: { name: string; email: string; password: string },
  meta: { ip: string; userAgent: string | null },
): Promise<OpenedSession> {
  if (!setupAllowed(appConfig)) throw new ConflictError('Le premier compte existe déjà.');
  assertPassword(input.password);
  const id = await createFirstAdmin(input);
  if (id === null) throw new ConflictError('Le premier compte existe déjà.');
  return { user: toCurrentUser(getUserRow(id)), token: openSession(id, meta) };
}

// ---- Gestion des comptes (admin) ---------------------------------------------------------------------------------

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

/** Nouveau mot de passe choisi par l'admin (ou généré) : toutes les sessions du compte sont fermées */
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

/** Rôle, nom, activation ; le dernier admin actif ne peut être ni rétrogradé ni désactivé */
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
    throw new ConflictError('Il faut garder au moins un administrateur actif.');
  updateUser(id, {
    name: fields.name?.trim(),
    role: fields.role,
    active: fields.active === undefined ? undefined : fields.active ? 1 : 0,
  });
  if (fields.active === false) deleteUserSessions(id);
}

/** Chaque compte change son propre mot de passe ; ses autres sessions sont fermées */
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
  if (!ok) throw new BadRequestError('Mot de passe actuel incorrect.');
  ownPasswordAttempts.reset(key);
  assertPassword(nextPassword);
  const nextHash = await hashPassword(nextPassword);
  // Réinitialisé par un admin pendant le calcul : son choix reste
  if (getUserRow(userId).password_hash !== currentHash)
    throw new BadRequestError('Mot de passe actuel incorrect.');
  updateUser(userId, { password_hash: nextHash });
  deleteUserSessions(userId, keepTokenHash);
}

/** Compte actif qui peut recevoir des prospects */
export function assertAssignableUser(id: number): void {
  const row = db().prepare('SELECT active FROM users WHERE id = ?').get(id) as
    { active: number } | undefined;
  if (!row) throw new BadRequestError('Compte inconnu.');
  if (row.active !== 1) throw new BadRequestError('Ce compte est désactivé.');
}
