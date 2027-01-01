/** Accounts and sessions in the database */
import { and, count, desc, eq, getColumns, isNotNull, isNull, lte, ne } from 'drizzle-orm';

import type {
  AccountOption,
  AccountView,
  CurrentUser,
  UserRole,
} from '../../../shared/accounts.js';
import { normalizeAccountEmail, SESSION_TOUCH_MS, SESSION_TTL_MS } from '../../auth.js';
import { ConflictError } from '../../lib/errors.js';
import { registeredModules } from '../../modules/registered.js';
import { ignoringCase } from '../../db/functions.js';
import { db, nowIso } from '../../db/index.js';
import { NotFoundError } from '../../db/leads.js';
import {
  callLogs,
  emailSequences,
  leadEvents,
  leads,
  liveLeads,
  sessions,
  texts,
  users,
} from '../../db/schema/index.js';

export type UserRow = typeof users.$inferSelect;

export function toCurrentUser(row: Pick<UserRow, 'id' | 'name' | 'email' | 'role'>): CurrentUser {
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

export function countUsers(): number {
  return db().select({ n: count() }).from(users).get()!.n;
}

export function getUserRow(id: number): UserRow {
  const row = db().select().from(users).where(eq(users.id, id)).get();
  if (!row) throw new NotFoundError('Account not found');
  return row;
}

export function findUserByEmail(email: string): UserRow | null {
  return (
    db()
      .select()
      .from(users)
      .where(eq(users.email, normalizeAccountEmail(email)))
      .get() ?? null
  );
}

export function insertUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}): number {
  const email = normalizeAccountEmail(input.email);
  if (findUserByEmail(email)) throw new ConflictError('An account with this email already exists.');
  const now = nowIso();
  return db()
    .insert(users)
    .values({
      name: input.name.trim(),
      email,
      password_hash: input.passwordHash,
      role: input.role,
      active: 1,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: users.id })
    .get().id;
}

export function updateUser(
  id: number,
  fields: Partial<Pick<UserRow, 'name' | 'role' | 'active' | 'password_hash' | 'last_login_at'>>,
): void {
  db()
    .update(users)
    .set({ ...fields, updated_at: nowIso() })
    .where(eq(users.id, id))
    .run();
}

/** Active admins: the last one is never removed (otherwise no one manages accounts anymore) */
export function activeAdminCount(): number {
  return db()
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.active, 1)))
    .get()!.n;
}

/** Every account, with the number of clients it follows */
const selectAccounts = () =>
  db()
    .select({
      ...getColumns(users),
      lead_count: count(liveLeads.id),
    })
    .from(users)
    .leftJoin(liveLeads, eq(liveLeads.assigned_user_id, users.id))
    .groupBy(users.id);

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
  return selectAccounts()
    .orderBy(desc(users.active), ignoringCase(users.name))
    .all()
    .map(toAccountView);
}

export function accountView(id: number): AccountView {
  const row = selectAccounts().where(eq(users.id, id)).get();
  if (!row) throw new NotFoundError('Account not found');
  return toAccountView(row);
}

export function accountOptions(): AccountOption[] {
  return db()
    .select({ id: users.id, name: users.name, role: users.role, active: users.active })
    .from(users)
    .orderBy(ignoringCase(users.name))
    .all()
    .map((row) => ({ ...row, active: row.active === 1 }));
}

/**
 * First administrator: everything that existed before accounts is assigned to them: leads, calls, events, sending
 * approvals, edited texts and searches with no author.
 */
export function attributeExistingRows(adminId: number): void {
  // Called inside the transaction that creates the first admin
  db().update(leads).set({ assigned_user_id: adminId }).where(isNull(leads.assigned_user_id)).run();
  db().update(callLogs).set({ user_id: adminId }).where(isNull(callLogs.user_id)).run();
  db().update(leadEvents).set({ user_id: adminId }).where(isNull(leadEvents.user_id)).run();
  db()
    .update(emailSequences)
    .set({ approved_by_user_id: adminId })
    .where(and(isNull(emailSequences.approved_by_user_id), isNotNull(emailSequences.approved_at)))
    .run();
  db()
    .update(texts)
    .set({ edited_by_user_id: adminId })
    .where(and(isNull(texts.edited_by_user_id), eq(texts.edited, 1)))
    .run();
  for (const { firstAccount } of registeredModules()) firstAccount?.(adminId);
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
    .insert(sessions)
    .values({
      token_hash: input.tokenHash,
      user_id: input.userId,
      created_at: now.toISOString(),
      last_seen_at: now.toISOString(),
      expires_at: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
      ip: input.ip,
      user_agent: input.userAgent?.slice(0, 300) ?? null,
    })
    .run();
}

/**
 * Account of a valid session (not expired, active account). The session is extended by SESSION_TTL_MS at most once an
 * hour; `touched` tells the server to send the cookie again with the new lifetime.
 */
export function sessionUser(
  tokenHash: string,
  now = new Date(),
): { user: CurrentUser; touched: boolean } | null {
  const row = db()
    .select({
      last_seen_at: sessions.last_seen_at,
      expires_at: sessions.expires_at,
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.user_id))
    .where(and(eq(sessions.token_hash, tokenHash), eq(users.active, 1)))
    .get();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    deleteSession(tokenHash);
    return null;
  }
  const touched = now.getTime() - new Date(row.last_seen_at).getTime() > SESSION_TOUCH_MS;
  if (touched) {
    db()
      .update(sessions)
      .set({
        last_seen_at: now.toISOString(),
        expires_at: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
      })
      .where(eq(sessions.token_hash, tokenHash))
      .run();
  }
  return { user: toCurrentUser(row), touched };
}

export function deleteSession(tokenHash: string): void {
  db().delete(sessions).where(eq(sessions.token_hash, tokenHash)).run();
}

/** Closes an account's sessions, except possibly the current one (password change) */
export function deleteUserSessions(userId: number, exceptTokenHash: string | null = null): void {
  db()
    .delete(sessions)
    .where(
      and(
        eq(sessions.user_id, userId),
        exceptTokenHash === null ? undefined : ne(sessions.token_hash, exceptTokenHash),
      ),
    )
    .run();
}

export function purgeExpiredSessions(now = new Date()): void {
  db().delete(sessions).where(lte(sessions.expires_at, now.toISOString())).run();
}
