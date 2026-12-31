/**
 * Chercher un métier par les mots de son nom, quand une base n'a rien de plus précis pour lui : « garage » trouve
 * « Garage du Port » et « GARAGES RÉUNIS ». Fonctions pures, testées dans names.spec.ts.
 */
import { simplifyText } from '../../../../sdk/server.js';
import type { TermsByKind } from '../../shared/types.js';
import type { SourceQuery } from './types.js';

/** Sans accent, sans pluriel : ce que deux façons d'écrire un métier ont en commun. Lettres, chiffres et espaces seulement. */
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
/** Le premier type visé dont un mot est dans le nom */
export const kindNamed = (
  words: TermsByKind,
  kinds: readonly string[],
  name: string,
): string | null => kinds.find((kind) => isNamed(name, words[kind] ?? [])) ?? null;

/** Mots des types visés pour lesquels cette source n'a aucun terme à elle */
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
/** Pour la clé du cache : rien quand il n'y a pas de mots, et les réponses déjà gardées servent encore */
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
/** Pour une base qui distingue les accents ; la majuscule reste à sa charge */
export const accentPattern = (stem: string): string =>
  [...stem].map((letter) => ACCENTS[letter] ?? letter).join('');
