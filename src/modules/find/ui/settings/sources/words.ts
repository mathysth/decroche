/** The sources and place types, each said in one line */
import { tr, trServer } from '../../../../../sdk/ui';
import type { BuiltinSourceId, SourceInfo, SourceOverviewEntry } from '../../../shared/types';
import { isBuiltin } from '../../source-names';

export const SOURCE_HINTS: Record<BuiltinSourceId, string> = {
  claude: tr('All over the internet, the way you’d do it yourself. The only source you pay for.'),
  sirene: tr('Every company in France, without phone numbers or emails.'),
  osm: tr('The map made by volunteers, often with the website and the phone number.'),
  overture: tr('Places from all over the world, gathered by Meta, Microsoft and Amazon.'),
  foursquare: tr('The places from the Foursquare app.'),
  google: tr('Fills in the phone number or website when a place is missing one.'),
};
export function sourceHint({ id, type }: Pick<SourceInfo, 'id' | 'type'>): string {
  if (isBuiltin(id)) return SOURCE_HINTS[id];
  return type === 'service' ? tr('A remote module.') : tr('An API you added.');
}

/** Why the switch of the last searching source no longer moves */
export const LAST_SOURCE = tr('The only one searching: you need at least one.');

/** What prevents using a source; nothing if it works */
export function problemOf({ missingEnv, state, stateDetail }: SourceOverviewEntry): string | null {
  if (missingEnv) return tr('Its key is missing');
  return state === 'unavailable' ? (trServer(stateDetail) ?? tr('Not answering')) : null;
}
