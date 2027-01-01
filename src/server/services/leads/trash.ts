/**
 * Deleting a client: it disappears everywhere right away, stays recoverable for 30 days, then is erased for good along
 * with what modules keep elsewhere. Each step is noted in the log.
 */
import { AsyncResource } from 'node:async_hooks';

import { TRASH_DAYS, type TrashedClient } from '../../../shared/audit.js';
import { audit, forgetClientInAudit } from '../../db/audit.js';
import { transaction } from '../../db/index.js';
import {
  eraseLead,
  getLeadRow,
  leadRecord,
  NotFoundError,
  restoreLead,
  trashedLeads,
  trashLead,
} from '../../db/leads.js';
import { trackActivity } from '../../lib/activity.js';
import { beforeLeadDeleted } from '../../modules/registry.js';
import { currentUserId } from '../accounts/context.js';
import { eraseFilesOfLead } from '../files/index.js';
import { stopOpenSequence } from '../outbox/sequences.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export const erasedAt = (deletedAt: string): string =>
  new Date(Date.parse(deletedAt) + TRASH_DAYS * DAY_MS).toISOString();

export function trashClient(id: number): void {
  const row = getLeadRow(id);
  const subject = row.name ?? leadRecord(row)?.name ?? row.website ?? row.email;
  transaction(() => {
    // Once recovered, it does not suddenly receive the e-mails scheduled in the meantime
    stopOpenSequence(id, 'manual');
    trashLead(id, currentUserId());
    audit('client.deleted', { leadId: id, subject });
  });
}

export const listTrash = (scope: number | null): TrashedClient[] =>
  trashedLeads(scope).map((row) => ({
    id: row.id,
    name: row.name,
    city: row.city,
    deletedAt: row.deleted_at,
    deletedBy: row.deleted_by_name,
    erasedAt: erasedAt(row.deleted_at),
  }));

export function restoreClient(id: number, scope: number | null): void {
  const found = trashedLeads(scope).find((row) => row.id === id);
  if (!found) throw new NotFoundError();
  transaction(() => {
    restoreLead(id);
    audit('client.restored', { leadId: id, subject: found.name });
  });
}

/** A client that a module fails to erase elsewhere waits for the next pass; the others go */
export async function eraseExpired(
  log: (message: string) => void,
  now = new Date(),
): Promise<number> {
  const expired = trashedLeads(null).filter((row) => erasedAt(row.deleted_at) <= now.toISOString());
  let erased = 0;
  for (const { id } of expired) {
    try {
      await beforeLeadDeleted(id);
      await eraseFilesOfLead(id);
      transaction(() => {
        eraseLead(id);
        forgetClientInAudit(id);
        audit('client.erased', { leadId: id, subject: null });
      });
      erased += 1;
    } catch (error) {
      log(
        `Client ${id} pas encore effacé, nouvel essai dans une heure : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (erased) log(`Clients effacés après ${TRASH_DAYS} jours : ${erased}`);
  return erased;
}

/** On startup, then every hour. No account: it is the tool that erases. */
export const startTrash = AsyncResource.bind((log: (message: string) => void): void => {
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void trackActivity('effacement de clients supprimés', eraseExpired(log))
      .catch((error: unknown) => console.error('[decroche] Clients supprimés', error))
      .finally(() => {
        running = false;
      });
  };
  run();
  setInterval(run, HOUR_MS).unref();
});
