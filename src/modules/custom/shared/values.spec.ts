import { describe, expect, it } from 'vitest';

import type { Choice, CustomField, FieldType } from './definition.js';
import {
  checkValue,
  choiceNamed,
  convertValue,
  ENGLISH,
  FRENCH,
  readText,
  sameName,
  textOf,
  type Stored,
} from './values.js';

const CHOICES: Choice[] = [
  { id: 'caaaaaaa1', label: 'Prévu', color: 0 },
  { id: 'caaaaaaa2', label: 'Terminé', color: 2 },
];
const field = (type: FieldType): Pick<CustomField, 'type' | 'choices'> =>
  type === 'choice' ? { type, choices: CHOICES } : { type, choices: undefined };
const check = (type: FieldType, raw: unknown) => {
  const checked = checkValue(field(type), raw);
  return checked.ok ? checked.value : 'refusé';
};

describe('ce qui est accepté', () => {
  it('garde chaque type sous une seule écriture', () => {
    expect(check('text', '  a \n b ')).toBe('a b');
    expect(check('long_text', 'a\r\nb')).toBe('a\nb');
    expect(check('number', 12.5)).toBe(12.5);
    expect(check('amount', 125050)).toBe(125050);
    expect(check('date', '2027-03-15')).toBe('2027-03-15');
    expect(check('boolean', false)).toBe(false);
    expect(check('choice', 'caaaaaaa2')).toBe('caaaaaaa2');
    expect(check('link', 'exemple.fr/x')).toBe('https://exemple.fr/x');
    expect(check('email', 'A@B.fr')).toBe('a@b.fr');
    expect(check('phone', '06 12 34 56 78')).toBe('+33612345678');
    expect(check('client', 12)).toBe(12);
  });

  it('comprend un champ vidé', () => {
    for (const type of ['text', 'amount', 'boolean', 'choice', 'client'] as const) {
      expect(check(type, null)).toBeNull();
      expect(check(type, ' ')).toBeNull();
    }
  });

  it.each<[FieldType, unknown]>([
    ['text', 'a'.repeat(301)],
    ['text', { a: 1 }],
    ['number', '12'],
    ['number', 1e13],
    ['amount', 12.5],
    ['amount', -1],
    ['date', '2027-02-30'],
    ['date', '15/03/2027'],
    ['boolean', 'oui'],
    ['choice', 'caaaaaaa9'],
    ['link', 'javascript:alert(1)'],
    ['link', 'data:text/html,x'],
    ['link', 'https://exemple.fr/a b'],
    ['email', 'nope'],
    ['phone', 'abc'],
    ['client', -1],
    ['person', '2'],
  ])('refuse %s : %j', (type, raw) => {
    expect(check(type, raw)).toBe('refusé');
  });
});

describe('ce qui est écrit en toutes lettres', () => {
  it('relit ce qu’un export a écrit, dans les deux langues', () => {
    const values: [FieldType, Stored][] = [
      ['number', 12.5],
      ['amount', 125050],
      ['date', '2027-03-15'],
      ['boolean', true],
      ['boolean', false],
      ['choice', 'caaaaaaa1'],
    ];
    for (const words of [FRENCH, ENGLISH])
      for (const [type, value] of values)
        expect(readText(field(type), textOf(field(type), value, words))).toEqual({
          ok: true,
          value,
        });
  });

  it('lit une date française, le jour d’abord, et un choix sans accents', () => {
    expect(readText(field('date'), '3/4/2027')).toEqual({ ok: true, value: '2027-04-03' });
    expect(readText(field('choice'), 'termine')).toEqual({ ok: true, value: 'caaaaaaa2' });
    expect(readText(field('date'), '31/02/2027').ok).toBe(false);
  });

  it('préfère un choix encore proposé à un choix retiré du même nom', () => {
    const both: Choice[] = [
      { id: 'cold00000', label: 'Prévu', color: 0, removed: true },
      ...CHOICES,
    ];
    expect(choiceNamed(both, 'prévu')?.id).toBe('caaaaaaa1');
    expect(sameName('État', 'etat')).toBe(true);
    expect(sameName('東京', '大阪')).toBe(false);
  });
});

describe('changer de type', () => {
  const convert = (from: FieldType, to: FieldType, value: Stored) => {
    const checked = convertValue(field(from), field(to), value);
    return checked.ok ? checked.value : 'refusé';
  };

  it('garde la valeur quand elle rentre', () => {
    expect(convert('text', 'number', '1 234,5')).toBe(1234.5);
    expect(convert('number', 'amount', 12.5)).toBe(1250);
    expect(convert('amount', 'number', 125050)).toBe(1250.5);
    expect(convert('choice', 'text', 'caaaaaaa1')).toBe('Prévu');
  });

  it('refuse plutôt que d’en perdre un morceau', () => {
    expect(convert('number', 'amount', 12.345)).toBe('refusé');
    expect(convert('text', 'number', '01000')).toBe('refusé');
    expect(convert('text', 'number', '12 kg')).toBe('refusé');
    expect(convert('long_text', 'text', 'a\nb')).toBe('refusé');
  });
});
