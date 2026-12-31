/**
 * Compte qui fait la requête en cours, porté par AsyncLocalStorage : les services (journal, import,
 * recherche) le lisent sans qu'on le passe de fonction en fonction. Hors requête (envoi automatique, relève des
 * boîtes, reprise au démarrage), il n'y a pas de compte : l'action est celle de l'outil.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { CurrentUser } from '../../../shared/accounts.js';

const storage = new AsyncLocalStorage<{ user: CurrentUser }>();

export function runAsUser<T>(user: CurrentUser, fn: () => T): T {
  return storage.run({ user }, fn);
}

/** Au nom de l'outil, même appelé pendant la demande de quelqu'un : ce qui réagit à un événement voit toujours tout */
export const runAsTool = <T>(fn: () => T): T => storage.exit(fn);

export function currentUser(): CurrentUser | null {
  return storage.getStore()?.user ?? null;
}

export function currentUserId(): number | null {
  return currentUser()?.id ?? null;
}

/** Compte commercial : ce qu'il voit est limité à ses prospects et à ses recherches. Null : tout (admin ou outil). */
export function salesScope(): number | null {
  const user = currentUser();
  return user && user.role !== 'admin' ? user.id : null;
}
