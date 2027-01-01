import { describe, expect, it } from 'vitest';

import { parseRichText, richTextExcerpt, writeRichText } from './rich-text.js';

const roundTrip = (text: string, mode?: 'rich' | 'blocks' | 'plain') =>
  writeRichText(parseRichText(text, mode));

describe('rich text', () => {
  it.each([
    '',
    'Call back Thursday\n\nAsk for Paul\n',
    '## Offer\n- **Pro** at €49\n- commission\nend',
    '1. one\n2. two\n5. five\n1. other',
    '  - indented bullet\n* star\n#tag\n#### four',
    'name_of_file and 2 ** 3 ** 4, **_both of them_** then _italic_',
    '• “No time”\n→ I understand.',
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
    const text = '**one _two_ three**';
    expect(roundTrip(text)).toBe(text);
  });

  it('writes a one-line excerpt without marks', () => {
    expect(richTextExcerpt('## Titre\n\n- **a**\n- b')).toBe('Titre, a, b');
  });
});
