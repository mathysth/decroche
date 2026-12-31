import { describe, expect, it } from 'vitest';

import { columnOf, formatOf, numberText } from './cells';

describe('cases d’un fichier Excel', () => {
  it('trouve la colonne', () => {
    expect(['A1', 'Z9', 'AA1', 'AB12'].map(columnOf)).toEqual([0, 25, 26, 27]);
  });

  it('reconnaît une date, une heure ou un pourcentage', () => {
    expect(formatOf(14)).toBe('date');
    expect(formatOf(164, 'dd/mm/yyyy hh:mm')).toBe('datetime');
    expect(formatOf(165, '0.0%')).toBe('percent');
    expect(formatOf(166, '#,##0.00 "dollars"')).toBe('general');
    expect(formatOf(167, '[$€-fr-FR] #,##0')).toBe('general');
  });

  it('écrit la valeur comme Excel', () => {
    expect(numberText(46386, 'date', 'fr-FR')).toBe('30/12/2026');
    expect(numberText(0.5, 'time', 'fr-FR')).toBe('12:00');
    expect(numberText(1200, 'general', 'en-GB')).toBe('1,200');
  });
});
