import { describe, expect, it } from 'vitest';

import { parseAnswer, piecesOf, plainAnswer } from './answer.js';
import { withoutHalfRef } from './assistant.js';

describe('assistant answer', () => {
  it('separates the clients mentioned from the text', () => {
    expect(piecesOf('Call [[12|Péniche Amarante]] tomorrow')).toEqual([
      { text: 'Rappelle ' },
      { text: 'Péniche Amarante', clientId: 12 },
      { text: ' demain' },
    ]);
    expect(plainAnswer('Call [[12|Péniche Amarante]].')).toBe('Call Péniche Amarante.');
  });

  it('hides a half-written client', () => {
    expect(withoutHalfRef('Call [[12|Pén')).toBe('Rappelle ');
    expect(withoutHalfRef('Call [[12|Péniche]]')).toBe('Call [[12|Péniche]]');
  });

  it('reads a table, even with a client in a cell', () => {
    const [intro, table, after] = parseAnswer(
      'Here it is:\n\n| Client | City |\n|---|---|\n| [[12|Amarante]] | Lyon |\n| Loft |\n\nDone.',
    ).filter((block) => block.type !== 'paragraph' || block.spans.length);
    expect(intro?.type).toBe('paragraph');
    expect(after?.type).toBe('paragraph');
    if (table?.type !== 'table') throw new Error('no table');
    expect(table.head.map(([cell]) => cell?.text)).toEqual(['Client', 'City']);
    expect(table.rows[0]?.map(([cell]) => cell?.text)).toEqual(['[[12|Amarante]]', 'Lyon']);
    // A row that is too short keeps all its cells
    expect(table.rows[1]).toHaveLength(2);
  });

  it('waits for the line of dashes before showing a table', () => {
    expect(parseAnswer('| Client | Vi')).toHaveLength(1);
    expect(parseAnswer('| Client | Ville |')).toEqual([]);
  });
});
