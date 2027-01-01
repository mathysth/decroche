import { describe, expect, it } from 'vitest';

import { FILE_NAME_MAX, fileName, renamedFile } from './files.js';

describe('file name', () => {
  it('is a name, never a path', () => {
    expect(fileName('../../etc/passwd')).toBe('.. .. etc passwd');
    expect(fileName(' dossier\\plan\n.pdf ')).toBe('dossier plan .pdf');
    expect(fileName('Re\u0301sume\u0301.pdf')).toBe('Résumé.pdf');
  });

  it('keeps its extension when renamed', () => {
    expect(renamedFile('Proposition.pdf', 'Offre Royal')).toBe('Offre Royal.pdf');
    expect(renamedFile('Proposition.PDF', 'Offre.pdf')).toBe('Offre.pdf');
    expect(renamedFile('Flyer.pdf', 'Flyer v1.2')).toBe('Flyer v1.2.pdf');
    expect(renamedFile('LISEZMOI', 'Notes')).toBe('Notes');
    expect(renamedFile('plan.pdf', '  ')).toBe('');
  });

  it('stays under the allowed length', () => {
    const name = renamedFile('plan.jpeg', 'a'.repeat(400));
    expect(name).toHaveLength(FILE_NAME_MAX);
    expect(name.endsWith('.jpeg')).toBe(true);
  });
});
