import { describe, expect, it } from 'vitest';

import { NAME_MAX, renamed } from './documents.js';

describe('renommer un document', () => {
  it('garde l’extension du fichier', () => {
    expect(renamed('Proposition.pdf', 'Offre Royal')).toBe('Offre Royal.pdf');
    expect(renamed('Proposition.PDF', 'Offre.pdf')).toBe('Offre.pdf');
    expect(renamed('Flyer.pdf', 'Flyer v1.2')).toBe('Flyer v1.2.pdf');
    expect(renamed('LISEZMOI', 'Notes')).toBe('Notes');
  });

  it('reste sous la longueur permise', () => {
    const name = renamed('plan.jpeg', 'a'.repeat(400));
    expect(name).toHaveLength(NAME_MAX);
    expect(name.endsWith('.jpeg')).toBe(true);
  });
});
