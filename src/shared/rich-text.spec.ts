import { describe, expect, it } from 'vitest';

import { parseRichText, richTextExcerpt, writeRichText } from './rich-text.js';

const roundTrip = (text: string, mode?: 'rich' | 'blocks' | 'plain') =>
  writeRichText(parseRichText(text, mode));

describe('rich text', () => {
  it.each([
    '',
    'Rappeler jeudi\n\nDemander Paul\n',
    '## Offre\n- **Pro** à 49 €\n- commission\nfin',
    '1. un\n2. deux\n5. cinq\n1. autre',
    '  - puce en retrait\n* étoile\n#tag\n#### quatre',
    'nom_de_fichier et 2 ** 3 ** 4, **_les deux_** puis _italique_',
    '• « Pas le temps »\n→ Je comprends.',
  ])('gives back the same text: %j', (text) => {
    expect(roundTrip(text)).toBe(text);
    expect(roundTrip(text, 'blocks')).toBe(text);
    expect(roundTrip(text, 'plain')).toBe(text);
  });

  it('reads bold, italic and lists', () => {
    expect(parseRichText('- **Pro** _cher_')).toEqual([
      {
        type: 'bullets',
        items: [
          [
            { text: 'Pro', bold: true, italic: false },
            { text: ' ', bold: false, italic: false },
            { text: 'cher', bold: false, italic: true },
          ],
        ],
      },
    ]);
  });

  it('keeps edge spaces outside the marks', () => {
    expect(
      writeRichText([{ type: 'paragraph', spans: [{ text: 'gras ', bold: true, italic: false }] }]),
    ).toBe('**gras** ');
  });

  it('shares one pair of marks between touching bold spans', () => {
    const text = '**un _deux_ trois**';
    expect(roundTrip(text)).toBe(text);
  });

  it('writes a one-line excerpt without marks', () => {
    expect(richTextExcerpt('## Titre\n\n- **a**\n- b')).toBe('Titre, a, b');
  });
});
