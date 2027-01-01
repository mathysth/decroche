/** The sources and place types, each said in one line */
import { tr, trServer } from '../../../../../sdk/ui';
import type { BuiltinSourceId, SourceInfo, SourceOverviewEntry } from '../../../shared/types';
import { isBuiltin } from '../../source-names';

export const SOURCE_HINTS: Record<BuiltinSourceId, string> = {
  claude: tr('Partout sur internet, comme tu le ferais toi-même. La seule source payante.'),
  sirene: tr('Toutes les entreprises de France, sans téléphone ni e-mail.'),
  osm: tr('La carte faite par des bénévoles, avec souvent le site et le téléphone.'),
  overture: tr('Des lieux du monde entier, réunis par Meta, Microsoft et Amazon.'),
  foursquare: tr('Les lieux de l’appli Foursquare.'),
  google: tr('Complète un lieu à qui il manque le téléphone ou le site.'),
};
export function sourceHint({ id, type }: Pick<SourceInfo, 'id' | 'type'>): string {
  if (isBuiltin(id)) return SOURCE_HINTS[id];
  return type === 'service' ? tr('Un module distant.') : tr('Une API que tu as ajoutée.');
}

/** Why the switch of the last searching source no longer moves */
export const LAST_SOURCE = tr('La seule qui cherche : il en faut au moins une.');

/** What prevents using a source; nothing if it works */
export function problemOf({ missingEnv, state, stateDetail }: SourceOverviewEntry): string | null {
  if (missingEnv) return tr('Il manque sa clé');
  return state === 'unavailable' ? (trServer(stateDetail) ?? tr('Ne répond pas')) : null;
}
