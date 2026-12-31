import { describe, expect, it } from 'vitest';

import { decodeFile, isUsable, readImport } from './read-import';

describe('readImport', () => {
  it('reconnaît une liste d’adresses, commentaires ignorés', () => {
    const reading = readImport(
      '# à voir\nchateau-alma.fr\nhttps://www.halle.fr/privatiser?x=1\n\n',
    );
    expect(reading?.kind).toBe('addresses');
    expect(reading?.rows).toEqual([
      { website: 'chateau-alma.fr' },
      { website: 'https://www.halle.fr/privatiser?x=1' },
    ]);
  });

  it('lit un CSV et ses colonnes, dans l’ordre du fichier', () => {
    const reading = readImport('Téléphone;Nom;Couleur\n04 72 00 00 00;Château Alma;bleu');
    expect(reading).toMatchObject({ kind: 'table', fields: ['phone', 'name'] });
    expect(reading?.rows).toEqual([{ phone: '04 72 00 00 00', name: 'Château Alma' }]);
  });

  it('réécrit en CSV ce qui est copié depuis un tableur', () => {
    const reading = readImport('Nom\tVille\nHalle ; "Ouest"\tNantes');
    expect(reading?.text).toBe('"Nom";"Ville"\n"Halle ; ""Ouest""";"Nantes"');
    expect(reading?.rows).toEqual([{ name: 'Halle ; "Ouest"', city: 'Nantes' }]);
  });

  it('garde une première colonne vide à sa place', () => {
    expect(readImport('\tNom\tSite\n1\tAlma\talma.fr')?.rows).toEqual([
      { name: 'Alma', website: 'alma.fr' },
    ]);
  });

  it('ne lit rien dans un texte vide', () => {
    expect(readImport(' \n\n')).toBeNull();
  });
});

describe('isUsable', () => {
  it('demande de quoi reconnaître quelqu’un', () => {
    expect(isUsable(readImport('Site;Ville\nalma.fr;Lyon')!)).toBe(true);
    expect(isUsable(readImport('Ville;Notes\nLyon;à voir')!)).toBe(false);
    expect(isUsable(readImport('chateau-alma.fr')!)).toBe(true);
  });
});

describe('decodeFile', () => {
  const bytes = (...values: number[]) => new Uint8Array(values).buffer;

  it('garde les accents d’un fichier UTF-8 ou enregistré par Excel', () => {
    expect(decodeFile(new TextEncoder().encode('Château').buffer as ArrayBuffer)).toBe('Château');
    expect(decodeFile(bytes(0x43, 0x68, 0xe2, 0x74, 0x65, 0x61, 0x75))).toBe('Château');
  });

  it('refuse un classeur', () => {
    expect(decodeFile(bytes(0x50, 0x4b, 0x03, 0x04, 0x00, 0x00))).toBeNull();
  });
});
