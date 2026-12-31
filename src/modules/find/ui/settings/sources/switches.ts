/** Quelles sources serviront à la prochaine recherche, et lesquelles ne peuvent pas changer */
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
  /** Google complète les lieux trouvés par les autres. Seul, il ne trouve rien. */
  finds: boolean;
  /** Ce qui empêche de s'en servir ; l'interrupteur ne bouge pas */
  problem: string | null;
  /** On comptait dessus : ce problème-là se voit */
  broken: boolean;
  on: boolean;
  /** Il faut toujours une source qui cherche : la dernière en service ne se coupe pas */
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

/** Plus aucune ne cherche : une clé retirée, ou un réglage ancien */
export const findsNothing = (rows: readonly SourceSwitch[]): boolean =>
  !!rows.length && !rows.some(searches);
