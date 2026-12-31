import { expect, it } from 'vitest';

import type { DncEntry } from '../../../shared/types';
import { guessKind, matches } from './kind';

it('reconnaît ce qu’on colle', () => {
  expect(guessKind('contact@studio.fr')).toBe('email');
  expect(guessKind('06 12 34 56 78')).toBe('phone');
  expect(guessKind('+33 (0)6.12.34.56.78')).toBe('phone');
  expect(guessKind('123 456 789 00012')).toBe('siret');
  expect(guessKind('123456789')).toBe('siret');
  expect(guessKind('studio.fr')).toBe('domain');
  expect(guessKind('@studio.fr')).toBe('domain');
  expect(guessKind('https://www.péniche-alma.fr/contact')).toBe('domain');
  expect(guessKind('Péniche Alma')).toBeNull();
  expect(guessKind('')).toBeNull();
});

it('retrouve un numéro tapé comme on le dit', () => {
  const entry: DncEntry = {
    id: 1,
    kind: 'phone',
    value: '+33612345678',
    reason: 'Demandé au téléphone',
    createdAt: '2026-12-01T10:00:00.000Z',
  };
  expect(matches(entry, '0612')).toBe(true);
  expect(matches(entry, '06 12 34')).toBe(true);
  expect(matches(entry, 'téléphone')).toBe(true);
  expect(matches(entry, '0699')).toBe(false);
});
