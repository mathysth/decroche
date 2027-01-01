/**
 * Searching for a trade by the words in its name, when a database has nothing more precise for it: “garage” finds
 * “Garage du Port” and “GARAGES RÉUNIS”. Pure functions, tested in names.spec.ts.
 */
import { simplifyText } from '../../../../sdk/server.js';
import type { TermsByKind } from '../../shared/types.js';
import type { SourceQuery } from './types.js';

/** Without accents or plurals: what two ways of writing a trade have in common. Letters, digits and spaces only. */
export function stemOf(word: string): string {
  const plain = simplifyText(word)
    .replace(/[^a-z0-9 ]/g, '')
    .trim();
  return plain.length > 4 ? plain.replace(/[sx]$/, '') : plain;
}
export const stemsOf = (words: readonly string[]): string[] => [
  ...new Set(words.map(stemOf).filter((stem) => stem.length >= 3)),
];

export const isNamed = (name: string | null | undefined, words: readonly string[]): boolean => {
  const plain = simplifyText(name);
  return stemsOf(words).some((stem) => plain.includes(stem));
};
/** The first targeted type with a word in the name */
export const kindNamed = (
  words: TermsByKind,
  kinds: readonly string[],
  name: string,
): string | null => kinds.find((kind) => isNamed(name, words[kind] ?? [])) ?? null;

/** Words of the targeted types for which this source has no term of its own */
export function wordsWithout(
  terms: Readonly<Record<string, readonly unknown[] | undefined>>,
  { kinds, words }: Pick<SourceQuery, 'kinds' | 'words'>,
): TermsByKind {
  return Object.fromEntries(
    kinds.flatMap((kind) =>
      !terms[kind]?.length && words[kind]?.length ? [[kind, words[kind]]] : [],
    ),
  );
}
export const allWords = (words: TermsByKind): string[] => Object.values(words).flat();
/** For the cache key: nothing when there are no words, and already saved responses still work */
export const wordParams = (words: TermsByKind): { words?: TermsByKind } =>
  Object.keys(words).length ? { words } : {};

const ACCENTS: Record<string, string> = {
  a: '[aàâäÀÂÄ]',
  c: '[cçÇ]',
  e: '[eéèêëÉÈÊË]',
  i: '[iîïÎÏ]',
  o: '[oôöÔÖ]',
  u: '[uùûüÙÛÜ]',
  ' ': '[^a-z0-9]',
};
/** For a database that distinguishes accents; capitalization is left to it */
export const accentPattern = (stem: string): string =>
  [...stem].map((letter) => ACCENTS[letter] ?? letter).join('');
