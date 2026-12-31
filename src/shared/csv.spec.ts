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
  it('choisit le séparateur le plus fréquent hors guillemets', () => {
    expect(detectSeparator('nom;site;ville\nA;a.fr;Lyon')).toBe(';');
    expect(detectSeparator('nom,site\nA,a.fr')).toBe(',');
    expect(detectSeparator('"a;b;c",d\n')).toBe(',');
  });
});

describe('parseCsv', () => {
  it('gère guillemets, guillemets doublés, CRLF et BOM', () => {
    const text = '\uFEFFnom,site\r\n"Studio, A","x.fr"\r\n"Il dit ""oui""",y.fr\r\n';
    expect(parseCsv(text)).toEqual([
      ['nom', 'site'],
      ['Studio, A', 'x.fr'],
      ['Il dit "oui"', 'y.fr'],
    ]);
  });

  it('garde les retours à la ligne d’une cellule entre guillemets et ignore les lignes vides', () => {
    expect(parseCsv('"a\nb",c\n\n;\n', ',')).toEqual([['a\nb', 'c'], [';']]);
  });
});

describe('detectColumns', () => {
  it('reconnaît les en-têtes français et anglais', () => {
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

  it('reconnaît un en-tête qui commence par un mot-clé', () => {
    expect(detectColumns([['Nom du studio', 'Site web du studio']]).mapping).toEqual({
      name: 0,
      website: 1,
    });
  });

  it('devine les colonnes d’après le contenu sans en-tête', () => {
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
  it('produit des lignes d’import, cellules vides à null', () => {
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

it('urlsToImportRows ignore lignes vides et commentaires', () => {
  expect(urlsToImportRows('https://a.fr\n\n# à voir\n  b.fr  \n')).toEqual([
    { website: 'https://a.fr' },
    { website: 'b.fr' },
  ]);
});

it('toCsv échappe séparateurs, guillemets et formules', () => {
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

it('toCsv garde un numéro international tel quel', () => {
  expect(toCsv(['tel'], [['+41 79 123 45 67'], ['+1+1']])).toBe(
    "\uFEFFtel\r\n+41 79 123 45 67\r\n'+1+1\r\n",
  );
});
