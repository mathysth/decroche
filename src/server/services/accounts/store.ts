/** Comptes et sessions en base */
import type {
  AccountOption,
  AccountView,
  CurrentUser,
  UserRole,
} from '../../../shared/accounts.js';
import { normalizeAccountEmail, SESSION_TOUCH_MS, SESSION_TTL_MS } from '../../auth.js';
import { ConflictError } from '../../lib/errors.js';
import { db, nowIso } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  active: number;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export function toCurrentUser(row: Pick<UserRow, 'id' | 'name' | 'email' | 'role'>): CurrentUser {
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

export function countUsers(): number {
  return (db().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

export function getUserRow(id: number): UserRow {
  const row = db().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  if (!row) throw new NotFoundError('Compte introuvable');
  return row;
}

export function findUserByEmail(email: string): UserRow | null {
  return (
    (db().prepare('SELECT * FROM users WHERE email = ?').get(normalizeAccountEmail(email)) as
      UserRow | undefined) ?? null
  );
}

export function insertUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}): number {
  const email = normalizeAccountEmail(input.email);
  if (findUserByEmail(email)) throw new ConflictError('Un compte existe déjà avec cet e-mail.');
  const now = nowIso();
  const result = db()
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`,
    )
    .run(input.name.trim(), email, input.passwordHash, input.role, now, now);
  return Number(result.lastInsertRowid);
}

export function updateUser(
  id: number,
  fields: Partial<Pick<UserRow, 'name' | 'role' | 'active' | 'password_hash' | 'last_login_at'>>,
): void {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  entries.push(['updated_at', nowIso()]);
  db()
    .prepare(`UPDATE users SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, value]) => value as string | number | null), id);
}

/** Administrateurs actifs : on ne retire jamais le dernier (sinon plus personne ne gère les comptes) */
export function activeAdminCount(): number {
  return (
    db().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get() as {
      n: number;
    }
  ).n;
}

const ACCOUNT_SELECT = `SELECT users.*,
  (SELECT COUNT(*) FROM live_leads AS leads WHERE leads.assigned_user_id = users.id) AS lead_count
  FROM users`;

function toAccountView(row: UserRow & { lead_count: number }): AccountView {
  return {
    ...toCurrentUser(row),
    active: row.active === 1,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    leadCount: row.lead_count,
  };
}

export function listAccounts(): AccountView[] {
  return (
    db()
      .prepare(`${ACCOUNT_SELECT} ORDER BY active DESC, name COLLATE NOCASE`)
      .all() as unknown as (UserRow & {
      lead_count: number;
    })[]
  ).map(toAccountView);
}

export function accountView(id: number): AccountView {
  const row = db().prepare(`${ACCOUNT_SELECT} WHERE users.id = ?`).get(id) as
    (UserRow & { lead_count: number }) | undefined;
  if (!row) throw new NotFoundError('Compte introuvable');
  return toAccountView(row);
}

export function accountOptions(): AccountOption[] {
  return (
    db().prepare('SELECT id, name, role, active FROM users ORDER BY name COLLATE NOCASE').all() as {
      id: number;
      name: string;
      role: UserRole;
      active: number;
    }[]
  ).map((row) => ({ id: row.id, name: row.name, role: row.role, active: row.active === 1 }));
}

/**
 * Premier administrateur : tout ce qui existait avant les comptes lui est attribué — prospects, appels,
 * événements, validations d'envoi, textes modifiés et recherches sans auteur.
 */
export function attributeExistingRows(adminId: number): void {
  // Appelée dans la transaction qui crée le premier admin (pas de transaction imbriquée en SQLite)
  {
    const database = db();
    database
      .prepare('UPDATE leads SET assigned_user_id = ? WHERE assigned_user_id IS NULL')
      .run(adminId);
    database.prepare('UPDATE call_logs SET user_id = ? WHERE user_id IS NULL').run(adminId);
    database.prepare('UPDATE lead_events SET user_id = ? WHERE user_id IS NULL').run(adminId);
    database
      .prepare(
        'UPDATE email_sequences SET approved_by_user_id = ? WHERE approved_by_user_id IS NULL AND approved_at IS NOT NULL',
      )
      .run(adminId);
    database
      .prepare(
        'UPDATE texts SET edited_by_user_id = ? WHERE edited_by_user_id IS NULL AND edited = 1',
      )
      .run(adminId);
    database
      .prepare('UPDATE discovery_searches SET user_id = ? WHERE user_id IS NULL')
      .run(adminId);
  }
}

// ---- Sessions ----------------------------------------------------------------------------------------------------

export function insertSession(input: {
  tokenHash: string;
  userId: number;
  ip: string | null;
  userAgent: string | null;
  now?: Date;
}): void {
  const now = input.now ?? new Date();
  db()
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.tokenHash,
      input.userId,
      now.toISOString(),
      now.toISOString(),
      new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
      input.ip,
      input.userAgent?.slice(0, 300) ?? null,
    );
}

/**
 * Compte d'une session valable (non expirée, compte actif). La session est prolongée de SESSION_TTL_MS au plus une fois
 * par heure ; `touched` dit au serveur de renvoyer le cookie avec la nouvelle durée.
 */
export function sessionUser(
  tokenHash: string,
  now = new Date(),
): { user: CurrentUser; touched: boolean } | null {
  const row = db()
    .prepare(
      `SELECT sessions.last_seen_at, sessions.expires_at, users.id, users.name, users.email, users.role
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND users.active = 1`,
    )
    .get(tokenHash) as
    | (Pick<UserRow, 'id' | 'name' | 'email' | 'role'> & {
        last_seen_at: string;
        expires_at: string;
      })
    | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    deleteSession(tokenHash);
    return null;
  }
  const touched = now.getTime() - new Date(row.last_seen_at).getTime() > SESSION_TOUCH_MS;
  if (touched) {
    db()
      .prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?')
      .run(now.toISOString(), new Date(now.getTime() + SESSION_TTL_MS).toISOString(), tokenHash);
  }
  return { user: toCurrentUser(row), touched };
}

export function deleteSession(tokenHash: string): void {
  db().prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

/** Ferme les sessions d'un compte, sauf éventuellement celle en cours (changement de mot de passe) */
export function deleteUserSessions(userId: number, exceptTokenHash: string | null = null): void {
  db()
    .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?')
    .run(userId, exceptTokenHash);
}

export function purgeExpiredSessions(now = new Date()): void {
  db().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
}
