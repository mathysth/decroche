import { expect, it } from 'vitest';

import { accentPattern, isNamed, kindNamed, stemsOf, wordParams, wordsWithout } from './names.js';

it('recognises a trade in the plural, with or without accents', () => {
  expect(isNamed('GARAGES RÉUNIS', ['garage'])).toBe(true);
  expect(isNamed('Clinique vétérinaire du Lac', ['Vétérinaires'])).toBe(true);
  expect(isNamed('Boulangerie', ['garage'])).toBe(false);
  expect(isNamed(null, ['garage'])).toBe(false);
});

it('forgets words that are too short: they are in every name', () => {
  expect(stemsOf(['a', 'le', 'bar', 'bars'])).toEqual(['bar', 'bars']);
});

it('files a record under the first type with a word in the name', () => {
  const words = { garage: ['garage'], body: ['carrosserie'] };
  expect(kindNamed(words, ['garage', 'body'], 'Carrosserie du Port')).toBe('body');
  expect(kindNamed(words, ['garage'], 'Carrosserie du Port')).toBeNull();
});

it('only uses the words where the database has nothing more precise', () => {
  const query = { kinds: ['garage', 'body'], words: { garage: ['garage'], body: ['carrosserie'] } };
  expect(wordsWithout({ garage: ['shop=car_repair'] }, query)).toEqual({ body: ['carrosserie'] });
});

it('doesn’t change the key of an already saved response', () => {
  expect(wordParams({})).toEqual({});
});

it('finds every accented letter', () => {
  expect(new RegExp(accentPattern('veterinaire'), 'i').test('VÉTÉRINAIRE')).toBe(true);
});
