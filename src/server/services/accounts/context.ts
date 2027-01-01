/**
 * Account making the current request, carried by AsyncLocalStorage: services (log, import, search) read it without
 * passing it from function to function. Outside a request (automatic sending, mailbox checking, resuming on startup),
 * there is no account: the action is the tool's own.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { CurrentUser } from '../../../shared/accounts.js';

const storage = new AsyncLocalStorage<{ user: CurrentUser }>();

export function runAsUser<T>(user: CurrentUser, fn: () => T): T {
  return storage.run({ user }, fn);
}

/** In the tool's name, even when called during someone's request: whatever reacts to an event always sees everything */
export const runAsTool = <T>(fn: () => T): T => storage.exit(fn);

export function currentUser(): CurrentUser | null {
  return storage.getStore()?.user ?? null;
}

export function currentUserId(): number | null {
  return currentUser()?.id ?? null;
}

/** Salesperson account: what it sees is limited to its leads and its searches. Null: everything (admin or tool). */
export function salesScope(): number | null {
  const user = currentUser();
  return user && user.role !== 'admin' ? user.id : null;
}
