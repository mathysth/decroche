/**
 * What we ask the sources for a search: the types ticked in Settings → Sources, and, for a trade nobody has described,
 * the words found by the plan. Pure functions, tested in query.spec.ts.
 */
import { kindLabel, simplifyText } from '../../../../sdk/server.js';
import type {
  DiscoveryPlan,
  PlanTerms,
  ResolvedArea,
  SourcesConfig,
  TermsByKind,
} from '../../shared/types.js';
import { effectiveSourcesConfig, placeKinds } from './config.js';
import { kindsOf, type SourceQuery } from './types.js';

/** A source queried word by word: at most this many requests */
const MAX_QUERIES = 5;

const LINK_WORDS = new Set(
  'a au aux en de du des d la le les l et ou autour pres dans sur vers in near around the and of'.split(
    ' ',
  ),
);
const DIRECTORY = /annuaire|pages jaunes|google|maps|liste|directory|yelp|avis/;

/** “garage automobile Nantes centre” → “garage automobile”: an old plan, with no words of its own */
export function wordsOfQueries(queries: readonly string[], geography: string): string[] {
  const place = new Set(simplifyText(geography).split(' '));
  const found = new Set<string>();
  for (const query of queries) {
    if (DIRECTORY.test(simplifyText(query))) continue;
    const words = query.split(/\s+/).filter((word) => {
      const plain = simplifyText(word);
      return plain && (LINK_WORDS.has(plain) || !place.has(plain));
    });
    const loose = (word: string | undefined) =>
      word !== undefined && LINK_WORDS.has(simplifyText(word));
    while (loose(words[0])) words.shift();
    while (loose(words.at(-1))) words.pop();
    if (words.length && words.length <= 4) found.add(words.join(' ').toLowerCase());
    if (found.size === 3) break;
  }
  return [...found];
}

const termsOfPlan = ({ terms, searchQueries, geography }: DiscoveryPlan): PlanTerms =>
  terms?.words.length
    ? terms
    : {
        osm: [],
        naf: [],
        overture: [],
        ...terms,
        words: wordsOfQueries(searchQueries, geography),
      };

export function sourceQuery(
  config: SourcesConfig,
  plan: DiscoveryPlan,
  area: ResolvedArea,
): SourceQuery {
  const kinds = kindsOf(plan.entityType);
  const known = placeKinds();
  const chosen = known.filter((kind) => config.placeKinds[kind.id]);
  const effective = effectiveSourcesConfig(config);
  const words: TermsByKind = {};
  for (const { entityType, words: own = [] } of chosen)
    if (own.length) words[entityType] = [...new Set([...(words[entityType] ?? []), ...own])];

  // A type that nothing describes: the plan says what it is looking for
  const described = new Set([
    ...known.map(({ entityType }) => entityType),
    ...config.sirene.naf.map(({ entityType }) => entityType),
    ...[config.osm.tags, config.overture.categories, config.foursquare.categories].flatMap(
      (terms) => Object.keys(terms).filter((kind) => terms[kind]?.length),
    ),
  ]);
  const open = kinds.find((kind) => !described.has(kind));
  if (open !== undefined) {
    const terms = termsOfPlan(plan);
    words[open] = terms.words;
    effective.osm.tags[open] = terms.osm;
    effective.overture.categories[open] = terms.overture;
    effective.sirene.naf.push(
      ...terms.naf.map((code) => ({
        code,
        label: '',
        entityType: open,
        keywords: [],
        enabled: true,
      })),
    );
  }

  const queries = new Map<string, SourceQuery['queries'][number]>();
  for (const kind of kinds) {
    const labels = chosen
      .filter(({ entityType }) => entityType === kind)
      .map(({ label }) => label.toLowerCase());
    const texts = words[kind]?.length ? words[kind] : labels;
    for (const text of texts) if (!queries.has(text)) queries.set(text, { text, kind });
  }
  if (queries.size === 0)
    for (const kind of kinds) queries.set(kind, { text: kindLabel(kind).toLowerCase(), kind });
  return {
    area,
    kinds,
    config: effective,
    words,
    queries: [...queries.values()].slice(0, MAX_QUERIES),
  };
}
