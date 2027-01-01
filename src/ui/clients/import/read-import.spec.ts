import { describe, expect, it } from 'vitest';

import { decodeFile, isUsable, readImport } from './read-import';

describe('readImport', () => {
  it('recognizes a list of addresses, comments ignored', () => {
    const reading = readImport(
      '# to check\nchateau-alma.fr\nhttps://www.halle.fr/privatiser?x=1\n\n',
    );
    expect(reading?.kind).toBe('addresses');
    expect(reading?.rows).toEqual([
      { website: 'chateau-alma.fr' },
      { website: 'https://www.halle.fr/privatiser?x=1' },
    ]);
  });

  it('reads a CSV and its columns, in file order', () => {
    const reading = readImport('Téléphone;Nom;Couleur\n04 72 00 00 00;Château Alma;bleu');
    expect(reading).toMatchObject({ kind: 'table', fields: ['phone', 'name'] });
    expect(reading?.rows).toEqual([{ phone: '04 72 00 00 00', name: 'Château Alma' }]);
  });

  it('rewrites as CSV what is copied from a spreadsheet', () => {
    const reading = readImport('Nom\tVille\nHalle ; "Ouest"\tNantes');
    expect(reading?.text).toBe('"Nom";"Ville"\n"Halle ; ""Ouest""";"Nantes"');
    expect(reading?.rows).toEqual([{ name: 'Halle ; "Ouest"', city: 'Nantes' }]);
  });

  it('keeps an empty first column in its place', () => {
    expect(readImport('\tNom\tSite\n1\tAlma\talma.fr')?.rows).toEqual([
      { name: 'Alma', website: 'alma.fr' },
    ]);
  });

  it('reads nothing in an empty text', () => {
    expect(readImport(' \n\n')).toBeNull();
  });
});

describe('isUsable', () => {
  it('asks for something to recognize someone by', () => {
    expect(isUsable(readImport('Site;Ville\nalma.fr;Lyon')!)).toBe(true);
    expect(isUsable(readImport('Ville;Notes\nLyon;à voir')!)).toBe(false);
    expect(isUsable(readImport('chateau-alma.fr')!)).toBe(true);
  });
});

describe('decodeFile', () => {
  const bytes = (...values: number[]) => new Uint8Array(values).buffer;

  it('keeps the accents of a file in UTF-8 or saved by Excel', () => {
    expect(decodeFile(new TextEncoder().encode('Château').buffer as ArrayBuffer)).toBe('Château');
    expect(decodeFile(bytes(0x43, 0x68, 0xe2, 0x74, 0x65, 0x61, 0x75))).toBe('Château');
  });

  it('refuses a workbook', () => {
    expect(decodeFile(bytes(0x50, 0x4b, 0x03, 0x04, 0x00, 0x00))).toBeNull();
  });
});
