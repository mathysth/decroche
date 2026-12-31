/** « Trouver » tel que les autres modules s'en servent, par `core.search` */
import type { SearchEngine } from '../../../sdk/server.js';
import { salesScope } from '../../../sdk/server.js';

import type { DiscoveryItem, DiscoverySearchSummary } from '../shared/types.js';
import { listItems, listSearches } from './db/searches.js';
import { assertItemsAccess, assertSearchAccess } from './search/access.js';
import {
  acceptItems,
  isActive,
  launchSearch,
  planSearch,
  requestStop,
  setItemsStatus,
} from './search/index.js';

const toSearch = (found: DiscoverySearchSummary) => ({
  id: found.id,
  title: found.title ?? null,
  request: found.prompt,
  running: isActive(found.status),
  problem: found.error,
  wanted: found.targetCount,
  found: found.counts.total,
  toDecide: found.counts.pending,
  kept: found.counts.accepted,
  costUsd: found.costUsd,
  createdAt: found.createdAt,
});
const toCompany = (item: DiscoveryItem) => ({
  id: item.id,
  searchId: item.searchId,
  name: item.name,
  website: item.website,
  city: item.city,
  phone: item.phone,
  email: item.email,
  kind: item.entityType,
  score: item.fitScore,
  reason: item.fitReason ?? item.discoveryNote,
  status: item.status,
  clientId: item.leadId,
});

export const engine: SearchEngine = {
  list: () => listSearches(salesScope()).map(toSearch),
  results(searchId) {
    assertSearchAccess(searchId);
    return listItems(searchId).map(toCompany);
  },
  async start(request, count) {
    const id = await planSearch(request, count);
    launchSearch(id, null);
    return id;
  },
  stop(searchId) {
    assertSearchAccess(searchId);
    requestStop(searchId);
  },
  keep(ids) {
    assertItemsAccess(ids);
    return acceptItems(ids).accepted.map(({ itemId, leadId }) => ({
      id: itemId,
      clientId: leadId,
    }));
  },
  reject(ids, why) {
    assertItemsAccess(ids);
    setItemsStatus(ids, 'rejected', { code: why ? 'other' : null, note: why });
  },
};
