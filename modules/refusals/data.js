/** What the pages and server.js read and change */
import { core } from 'decroche';

export const list = (collection, options) =>
  core.data.list({ collection, limit: 5000, ...options });
export const change = (collection, id, data) => core.data.update({ collection, id, data });
export const remove = (collection, id) => core.data.remove({ collection, id });

/** Newest first */
export const loadRefusals = (options) =>
  list('refusals', { sort: 'refusedAt', desc: true, ...options });
/** Without the ones we removed: kept so their call is not read again */
export const counted = (refusals) => refusals.filter(({ removed }) => !removed);
/** The same ones, with their client */
export async function withClients(refusals) {
  const ids = [...new Set(refusals.map(({ clientId }) => clientId))].slice(0, 2000);
  const clients = ids.length ? await core.clients.list({ ids, limit: 2000 }) : [];
  const byId = new Map(clients.map((client) => [client.id, client]));
  return refusals.flatMap((refusal) => {
    const client = byId.get(refusal.clientId);
    return client ? [{ ...refusal, client }] : [];
  });
}

export const addRefusal = (data) =>
  core.data.create({
    collection: 'refusals',
    data: {
      source: 'manual',
      callId: null,
      eventId: null,
      summary: null,
      quote: null,
      reasonIds: [],
      startedAt: null,
      readAt: null,
      failure: null,
      edited: false,
      refusedAt: new Date().toISOString(),
      ...data,
    },
  });
export const addReason = (data) =>
  core.data.create({
    collection: 'reasons',
    data: {
      slug: null,
      status: 'active',
      solutionText: null,
      solutionAvailable: false,
      solutionAt: null,
      ...data,
    },
  });
