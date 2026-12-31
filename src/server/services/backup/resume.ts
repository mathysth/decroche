/**
 * Reprise après un arrêt, au démarrage et après une restauration : la base peut contenir des travaux commencés par un
 * serveur qui n'existe plus.
 */
import { AsyncResource } from 'node:async_hooks';

import { restoreKeys } from '../../db/leads.js';
import { resumeModules } from '../../modules/registry.js';
import { purgeExpiredSessions } from '../accounts/store.js';
import { resumeInterruptedJobs } from '../jobs/index.js';
import { markInterruptedSends } from '../outbox/scheduler.js';

/**
 * Liée au contexte du démarrage, sans compte : après une restauration, celui de la requête n'existe peut-être plus dans
 * la base, et rien de ce qui reprend ne doit lui être attribué.
 */
export const resumeInterruptedWork = AsyncResource.bind((log: (message: string) => void): void => {
  const restored = restoreKeys();
  if (restored) log(`Clés de site ou de numéro recalculées : ${restored}`);
  purgeExpiredSessions();
  // Un e-mail resté « en cours d'envoi » n'est jamais renvoyé seul
  markInterruptedSends();
  resumeInterruptedJobs();
  resumeModules();
});
