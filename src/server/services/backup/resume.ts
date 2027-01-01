/**
 * Resuming after a stop, on startup and after a restore: the database may contain work started by a server that no
 * longer exists.
 */
import { AsyncResource } from 'node:async_hooks';

import { restoreKeys } from '../../db/leads.js';
import { resumeModules } from '../../modules/registry.js';
import { purgeExpiredSessions } from '../accounts/store.js';
import { resumeInterruptedJobs } from '../jobs/index.js';
import { markInterruptedSends } from '../outbox/scheduler.js';

/**
 * Bound to the startup context, with no account: after a restore, the request's account may no longer exist in the
 * database, and nothing that resumes must be attributed to it.
 */
export const resumeInterruptedWork = AsyncResource.bind((log: (message: string) => void): void => {
  const restored = restoreKeys();
  if (restored) log(`Clés de site ou de numéro recalculées : ${restored}`);
  purgeExpiredSessions();
  // An e-mail left “being sent” is never resent automatically
  markInterruptedSends();
  resumeInterruptedJobs();
  resumeModules();
});
