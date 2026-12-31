import { describe, expect, it } from 'vitest';

import { assemblePrompt, normalizeInstruction } from './ai-instructions.js';

describe('instructions de l’IA', () => {
  it('renvoie le texte de base tel quel sans consignes', () => {
    expect(assemblePrompt({ base: 'Base', language: 'fr', extra: '  ', override: null })).toBe(
      'Base',
    );
  });

  it('ajoute les consignes à la fin dans un bloc délimité', () => {
    const prompt = assemblePrompt({
      base: 'Base',
      language: 'fr',
      extra: ' Tutoie. ',
      override: null,
    });
    expect(prompt.startsWith('Base\n\n## Consignes du fondateur')).toBe(true);
    expect(prompt.endsWith('<consignes>\nTutoie.\n</consignes>')).toBe(true);
    expect(assemblePrompt({ base: 'Base', language: 'en', extra: 'x', override: null })).toContain(
      "## Founder's instructions",
    );
  });

  it('remplace le texte de base en mode avancé, consignes comprises', () => {
    expect(assemblePrompt({ base: 'Base', language: 'fr', extra: null, override: 'Autre' })).toBe(
      'Autre',
    );
    expect(
      assemblePrompt({ base: 'Base', language: 'fr', extra: 'x', override: 'Autre' }).startsWith(
        'Autre\n\n',
      ),
    ).toBe(true);
  });

  it('donne le même prompt à chaque appel (cache)', () => {
    const input = { base: 'Base', language: 'fr' as const, extra: 'x', override: null };
    expect(assemblePrompt(input)).toBe(assemblePrompt(input));
  });

  it('normalise les textes vides', () => {
    expect(normalizeInstruction('\r\n  ')).toBeNull();
    expect(normalizeInstruction(null)).toBeNull();
    expect(normalizeInstruction(' a\r\nb ')).toBe('a\nb');
  });
});
