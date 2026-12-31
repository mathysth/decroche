import { describe, expect, it } from 'vitest';

import { dialablePhone, formatPhone, phoneList, splitPhones, splitList } from './phones.js';

describe('numéros d’une fiche', () => {
  it('sépare une liste collée en un numéro par ligne', () => {
    expect(splitPhones('05 36 49 57 71, 06 39 98 25 73')).toEqual([
      '05 36 49 57 71',
      '06 39 98 25 73',
    ]);
    expect(splitPhones('0536495771 ; 0639982573\n+41 79 123 45 67')).toEqual([
      '0536495771',
      '0639982573',
      '+41 79 123 45 67',
    ]);
    expect(splitPhones('05 36 49 57 71 ou 06 39 98 25 73')).toHaveLength(2);
    expect(splitPhones('05.36.49.57.71')).toEqual(['05.36.49.57.71']);
    expect(splitPhones(' , ')).toEqual([]);
  });

  it('écrit un numéro français par paires, garde les autres tels quels', () => {
    expect(formatPhone('0536495771')).toBe('05 36 49 57 71');
    expect(formatPhone('05.36.49.57.71')).toBe('05 36 49 57 71');
    expect(formatPhone('+33 5 36 49 57 71')).toBe('05 36 49 57 71');
    expect(formatPhone('+33 (0)5 36 49 57 71')).toBe('05 36 49 57 71');
    expect(formatPhone('+41 79 123 45 67')).toBe('+41 79 123 45 67');
    expect(formatPhone('079 123 45 67', 'CH')).toBe('079 123 45 67');
    expect(formatPhone('+33536495771', 'CH')).toBe('+33 5 36 49 57 71');
  });

  it('numéro à composer en E.164 quand on sait le lire', () => {
    expect(dialablePhone('05 36 49 57 71')).toBe('+33536495771');
    expect(dialablePhone('079 123 45 67', 'CH')).toBe('+41791234567');
  });

  it('une fiche d’avant avec deux numéros sur une ligne en donne deux', () => {
    expect(phoneList(['05 36 49 57 71, 06 39 98 25 73', '06 39 98 25 73'])).toEqual([
      '05 36 49 57 71',
      '06 39 98 25 73',
    ]);
  });

  it('sépare une liste d’adresses', () => {
    expect(splitList('a@b.fr, c@d.fr; mailto:e@f.fr')).toEqual(['a@b.fr', 'c@d.fr', 'e@f.fr']);
  });
});
