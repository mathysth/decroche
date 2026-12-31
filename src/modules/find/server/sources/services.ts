/** Modules distants qui apportent des clients (`leads:supply`) : chacun est une source, tant qu'il est allumé */
import {
  askSupplier,
  leadSuppliers,
  type LeadSupplyQuery,
  type SuppliedLead,
} from '../../../../sdk/server.js';
import { circleOf, cityOf } from './own/fetch.js';
import { toRecord } from './own/values.js';
import { OK, OWN_RANK, registerSourceProvider } from './registry.js';
import type { SourceQuery, SourceRecord } from './types.js';

/** Autant que le contrat en accepte (server/modules/remote-schema) */
const LIMIT = 500;
export const serviceSourceId = (moduleId: string): string => `service-${moduleId}`;

export function supplyQuery({ area, queries }: SourceQuery): LeadSupplyQuery {
  return {
    queries: queries.map(({ text }) => text),
    city: cityOf(area),
    country: area.countryCode,
    ...circleOf(area),
    bbox: area.bbox,
    limit: LIMIT,
  };
}

export function suppliedRecords(
  leads: readonly SuppliedLead[],
  from: { source: string; name: string },
  { area, kinds }: SourceQuery,
): SourceRecord[] {
  const kind = kinds.length === 1 ? kinds[0]! : null;
  const records = leads.flatMap(
    (lead) => toRecord(lead, { ...from, kind, country: area.countryCode }) ?? [],
  );
  return [...new Map(records.map((record) => [record.externalId, record])).values()];
}

registerSourceProvider(() =>
  leadSuppliers().map(({ id, name }) => {
    const source = serviceSourceId(id);
    return {
      id: source,
      name,
      type: 'service',
      enabledByDefault: true,
      rank: OWN_RANK,
      availability: () => OK,
      cacheParams: (query) => ({ asked: supplyQuery(query), kinds: query.kinds }),
      fetch: async (query) => ({
        records: suppliedRecords(
          await askSupplier(id, supplyQuery(query)),
          { source, name },
          query,
        ),
        detail: null,
      }),
    };
  }),
);
