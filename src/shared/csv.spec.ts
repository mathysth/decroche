import { describe, expect, it } from 'vitest';

import {
  csvToImportRows,
  detectColumns,
  detectSeparator,
  parseCsv,
  toCsv,
  urlsToImportRows,
} from './csv.js';

describe('detectSeparator', () => {
  it('picks the most frequent separator outside quotes', () => {
    expect(detectSeparator('nom;site;ville\nA;a.fr;Lyon')).toBe(';');
    expect(detectSeparator('nom,site\nA,a.fr')).toBe(',');
    expect(detectSeparator('"a;b;c",d\n')).toBe(',');
  });
});

describe('parseCsv', () => {
  it('handles quotes, doubled quotes, CRLF and BOM', () => {
    const text = '\uFEFFnom,site\r\n"Studio, A","x.fr"\r\n"Il dit ""oui""",y.fr\r\n';
    expect(parseCsv(text)).toEqual([
      ['nom', 'site'],
      ['Studio, A', 'x.fr'],
      ['Il dit "oui"', 'y.fr'],
    ]);
  });

  it('keeps line breaks inside a quoted cell and ignores empty lines', () => {
    expect(parseCsv('"a\nb",c\n\n;\n', ',')).toEqual([['a\nb', 'c'], [';']]);
  });
});

describe('detectColumns', () => {
  it('recognises French and English headers', () => {
    const { mapping, hasHeader } = detectColumns([
      ['Nom', 'Site web', 'E-mail', 'Téléphone', 'Ville', 'Commentaire'],
    ]);
    expect(hasHeader).toBe(true);
    expect(mapping).toEqual({ name: 0, website: 1, email: 2, phone: 3, city: 4, notes: 5 });
    expect(detectColumns([['Company', 'URL', 'Phone number']]).mapping).toEqual({
      name: 0,
      website: 1,
      phone: 2,
    });
  });

  it('recognises a header that starts with a keyword', () => {
    expect(detectColumns([['Nom du studio', 'Site web du studio']]).mapping).toEqual({
      name: 0,
      website: 1,
    });
  });

  it('guesses the columns from the content when there is no header', () => {
    const rows = [
      ['Studio A', 'https://a.fr', 'a@a.fr', '0612345678'],
      ['Studio B', 'b.fr', 'b@b.fr', '06 12 34 56 79'],
    ];
    const { mapping, hasHeader } = detectColumns(rows);
    expect(hasHeader).toBe(false);
    expect(mapping).toEqual({ website: 1, email: 2, phone: 3, name: 0 });
  });
});

describe('csvToImportRows', () => {
  it('produces import rows, with empty cells as null', () => {
    const { rows, separator } = csvToImportRows(
      'Nom;Site web;Téléphone\nA;blocked.fr;\nB;https://b.fr;0612345679\n',
    );
    expect(separator).toBe(';');
    expect(rows).toEqual([
      { name: 'A', website: 'blocked.fr', phone: null },
      { name: 'B', website: 'https://b.fr', phone: '0612345679' },
    ]);
  });
});

it('urlsToImportRows ignores empty lines and comments', () => {
  expect(urlsToImportRows('https://a.fr\n\n# à voir\n  b.fr  \n')).toEqual([
    { website: 'https://a.fr' },
    { website: 'b.fr' },
  ]);
});

it('toCsv escapes separators, quotes and formulas', () => {
  expect(
    toCsv(
      ['a', 'b'],
      [
        ['x;y', '=1+1'],
        [null, 'il "dit"'],
      ],
    ),
  ).toBe('\uFEFFa;b\r\n"x;y";\'=1+1\r\n;"il ""dit"""\r\n');
});

it('toCsv keeps an international number as is', () => {
  expect(toCsv(['tel'], [['+41 79 123 45 67'], ['+1+1']])).toBe(
    "\uFEFFtel\r\n+41 79 123 45 67\r\n'+1+1\r\n",
  );
});
