import { expect, it } from 'vitest';

import { accentPattern, isNamed, kindNamed, stemsOf, wordParams, wordsWithout } from './names.js';

it('reconnaît un métier au pluriel, avec ou sans accent', () => {
  expect(isNamed('GARAGES RÉUNIS', ['garage'])).toBe(true);
  expect(isNamed('Clinique vétérinaire du Lac', ['Vétérinaires'])).toBe(true);
  expect(isNamed('Boulangerie', ['garage'])).toBe(false);
  expect(isNamed(null, ['garage'])).toBe(false);
});

it('oublie les mots trop courts : ils sont dans tous les noms', () => {
  expect(stemsOf(['a', 'le', 'bar', 'bars'])).toEqual(['bar', 'bars']);
});

it('range une fiche dans le premier type dont un mot est dans le nom', () => {
  const words = { garage: ['garage'], body: ['carrosserie'] };
  expect(kindNamed(words, ['garage', 'body'], 'Carrosserie du Port')).toBe('body');
  expect(kindNamed(words, ['garage'], 'Carrosserie du Port')).toBeNull();
});

it('ne prend les mots que là où la base n’a rien de plus précis', () => {
  const query = { kinds: ['garage', 'body'], words: { garage: ['garage'], body: ['carrosserie'] } };
  expect(wordsWithout({ garage: ['shop=car_repair'] }, query)).toEqual({ body: ['carrosserie'] });
});

it('ne change pas la clé d’une réponse déjà gardée', () => {
  expect(wordParams({})).toEqual({});
});

it('cherche toutes les lettres accentuées', () => {
  expect(new RegExp(accentPattern('veterinaire'), 'i').test('VÉTÉRINAIRE')).toBe(true);
});
