import { describe, expect, it } from 'vitest';

import { parseAnswer, piecesOf, plainAnswer } from './answer.js';
import { withoutHalfRef } from './assistant.js';

describe('réponse de l’assistant', () => {
  it('sépare les clients cités du texte', () => {
    expect(piecesOf('Rappelle [[12|Péniche Amarante]] demain')).toEqual([
      { text: 'Rappelle ' },
      { text: 'Péniche Amarante', clientId: 12 },
      { text: ' demain' },
    ]);
    expect(plainAnswer('Rappelle [[12|Péniche Amarante]].')).toBe('Rappelle Péniche Amarante.');
  });

  it('cache un client à moitié écrit', () => {
    expect(withoutHalfRef('Rappelle [[12|Pén')).toBe('Rappelle ');
    expect(withoutHalfRef('Rappelle [[12|Péniche]]')).toBe('Rappelle [[12|Péniche]]');
  });

  it('lit un tableau, même avec un client dans une case', () => {
    const [intro, table, after] = parseAnswer(
      'Voici :\n\n| Client | Ville |\n|---|---|\n| [[12|Amarante]] | Lyon |\n| Loft |\n\nVoilà.',
    ).filter((block) => block.type !== 'paragraph' || block.spans.length);
    expect(intro?.type).toBe('paragraph');
    expect(after?.type).toBe('paragraph');
    if (table?.type !== 'table') throw new Error('pas de tableau');
    expect(table.head.map(([cell]) => cell?.text)).toEqual(['Client', 'Ville']);
    expect(table.rows[0]?.map(([cell]) => cell?.text)).toEqual(['[[12|Amarante]]', 'Lyon']);
    // Une ligne trop courte garde toutes ses cases
    expect(table.rows[1]).toHaveLength(2);
  });

  it('attend la ligne de tirets avant de montrer un tableau', () => {
    expect(parseAnswer('| Client | Vi')).toHaveLength(1);
    expect(parseAnswer('| Client | Ville |')).toEqual([]);
  });
});
