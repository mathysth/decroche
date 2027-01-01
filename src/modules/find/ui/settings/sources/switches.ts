/** Which sources will be used for the next search, and which ones can't change */
import type {
  DiscoverySourceId,
  SourceInfo,
  SourceOverviewEntry,
  SourcesConfig,
} from '../../../shared/types';
import { problemOf } from './words';

export interface SourceSwitch {
  source: DiscoverySourceId;
  type: SourceInfo['type'];
  /** Google fills in the places found by the others. On its own, it finds nothing. */
  finds: boolean;
  /** What prevents using it; the switch doesn't move */
  problem: string | null;
  /** We were counting on it: that problem shows */
  broken: boolean;
  on: boolean;
  /** There must always be a source that searches: the last one in service can't be turned off */
  last: boolean;
}

const searches = ({ finds, on }: SourceSwitch): boolean => on && finds;

export function switchesOf(
  entries: readonly SourceOverviewEntry[],
  { enabled }: Pick<SourcesConfig, 'enabled'>,
): SourceSwitch[] {
  const rows = entries.map((entry) => {
    const problem = problemOf(entry);
    const wanted = enabled[entry.source] ?? false;
    return {
      source: entry.source,
      type: entry.type,
      finds: entry.finds,
      problem,
      broken: !!problem && wanted,
      on: !problem && wanted,
      last: false,
    };
  });
  const finders = rows.filter(searches);
  return rows.map((row) => ({ ...row, last: finders.length === 1 && row === finders[0] }));
}

/** None is searching anymore: a removed key, or an old setting */
export const findsNothing = (rows: readonly SourceSwitch[]): boolean =>
  !!rows.length && !rows.some(searches);
