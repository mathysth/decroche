/**
 * What we ask a source, in its own words: activity codes for Sirene, tags for OpenStreetMap, categories for Overture
 * and Foursquare. Some come from the chosen place types, the rest is added by hand.
 */
import { type PlaceKindInfo, quoted, tr } from '../../../../../sdk/ui';
import type {
  DiscoverySourceId,
  SourcesConfig,
  SourcesSettingsResponse,
  TermsByKind,
} from '../../../shared/types';
import { isBuiltin } from '../../source-names';

/** “59.20Z, names with “studio”, “répétition”” */
export const codeText = ({ code, keywords }: { code: string; keywords: string[] }): string =>
  keywords.length ? tr('{code}, names with {words}', { code, words: wordList(keywords) }) : code;
export const wordList = (words: readonly string[]): string => words.map(quoted).join(', ');

/** Chosen place types that this source knows, with the words it understands */
export function askedTo(
  source: DiscoverySourceId,
  kinds: readonly PlaceKindInfo[],
  { placeKinds }: Pick<SourcesConfig, 'placeKinds'>,
): { kind: PlaceKindInfo; terms: string }[] {
  const termsOf = (kind: PlaceKindInfo): string[] => {
    if (!isBuiltin(source)) return kind.words ?? [];
    if (source === 'claude' || source === 'google') return [];
    const written = source === 'sirene' ? kind.naf.map(codeText) : kind[source];
    // Nothing more precise: its words, searched in the names
    return written.length ? written : (kind.words ?? []);
  };
  return kinds
    .filter((kind) => placeKinds[kind.id] && termsOf(kind).length)
    .map((kind) => ({ kind, terms: termsOf(kind).join(', ') }));
}

/**
 * Nothing chosen and nothing added: the free databases have nothing to search for. Unless no module describes a trade:
 * they then take the words of the request.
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

/** Words added by hand, per business type */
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
