/** Quelles sources serviront à la prochaine recherche, et lesquelles ne peuvent pas changer */
import type { DiscoverySourceId, SourceOverviewEntry, SourcesConfig } from '../../../shared/types';
import { problemOf } from './words';

export interface SourceSwitch {
  source: DiscoverySourceId;
  /** Ce qui empêche de s'en servir ; l'interrupteur ne bouge pas */
  problem: string | null;
  /** On comptait dessus : ce problème-là se voit */
  broken: boolean;
  on: boolean;
  /** Il faut toujours une source qui cherche : la dernière en service ne se coupe pas */
  last: boolean;
}

/** Google complète les lieux trouvés par les autres. Seul, il ne trouve rien. */
const finds = ({ source, on }: SourceSwitch): boolean => on && source !== 'google';

export function switchesOf(
  entries: readonly SourceOverviewEntry[],
  { enabled }: Pick<SourcesConfig, 'enabled'>,
): SourceSwitch[] {
  const rows = entries.map((entry) => {
    const problem = problemOf(entry);
    const wanted = enabled[entry.source];
    return {
      source: entry.source,
      problem,
      broken: !!problem && wanted,
      on: !problem && wanted,
      last: false,
    };
  });
  const finders = rows.filter(finds);
  return rows.map((row) => ({ ...row, last: finders.length === 1 && row === finders[0] }));
}

/** Plus aucune ne cherche : une clé retirée, ou un réglage ancien */
export const findsNothing = (rows: readonly SourceSwitch[]): boolean =>
  !!rows.length && !rows.some(finds);
