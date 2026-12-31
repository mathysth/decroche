/**
 * Ce qu'on demande à une source, dans ses mots à elle : codes d'activité pour Sirene, tags pour OpenStreetMap, catégories
 * pour Overture et Foursquare. Une partie vient des types de lieux choisis, le reste s'ajoute à la main.
 */
import { type PlaceKindInfo, quoted, tr } from '../../../../../sdk/ui';
import type {
  DiscoverySourceId,
  SourcesConfig,
  SourcesSettingsResponse,
  TermsByKind,
} from '../../../shared/types';
import { isBuiltin } from '../../source-names';

/** « 59.20Z, noms avec « studio », « répétition » » */
export const codeText = ({ code, keywords }: { code: string; keywords: string[] }): string =>
  keywords.length ? tr('{code}, noms avec {words}', { code, words: wordList(keywords) }) : code;
export const wordList = (words: readonly string[]): string => words.map(quoted).join(', ');

/** Types de lieux choisis que cette source connaît, avec les mots qu'elle comprend */
export function askedTo(
  source: DiscoverySourceId,
  kinds: readonly PlaceKindInfo[],
  { placeKinds }: Pick<SourcesConfig, 'placeKinds'>,
): { kind: PlaceKindInfo; terms: string }[] {
  const termsOf = (kind: PlaceKindInfo): string[] => {
    if (!isBuiltin(source)) return kind.words ?? [];
    if (source === 'claude' || source === 'google') return [];
    const written = source === 'sirene' ? kind.naf.map(codeText) : kind[source];
    // Rien de plus précis : ses mots, cherchés dans les noms
    return written.length ? written : (kind.words ?? []);
  };
  return kinds
    .filter((kind) => placeKinds[kind.id] && termsOf(kind).length)
    .map((kind) => ({ kind, terms: termsOf(kind).join(', ') }));
}

/**
 * Rien de choisi et rien d'ajouté : les bases gratuites n'ont rien à chercher. Sauf si aucun module ne décrit un métier :
 * elles prennent alors les mots de la demande.
 */
export function asksNothing({
  config: { placeKinds, sirene, osm, overture, foursquare },
  placeKinds: known,
  ownTypes,
}: Pick<SourcesSettingsResponse, 'config' | 'placeKinds' | 'ownTypes'>): boolean {
  return (
    known.length > ownTypes.length &&
    !Object.values(placeKinds).some(Boolean) &&
    ![
      sirene.naf,
      ...Object.values(osm.tags),
      ...Object.values(overture.categories),
      ...Object.values(foursquare.categories),
    ].some((list) => list.length)
  );
}

export type TaggedSource = 'osm' | 'overture' | 'foursquare';

/** Mots ajoutés à la main, par type d'établissement */
export const extraOf = (source: TaggedSource, config: SourcesConfig): TermsByKind =>
  source === 'osm' ? config.osm.tags : config[source].categories;

export function withExtra(
  source: TaggedSource,
  config: SourcesConfig,
  terms: TermsByKind,
): Partial<SourcesConfig> {
  if (source === 'osm') return { osm: { tags: terms } };
  return source === 'overture'
    ? { overture: { ...config.overture, categories: terms } }
    : { foursquare: { categories: terms } };
}
