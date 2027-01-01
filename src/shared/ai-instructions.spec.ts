import { describe, expect, it } from 'vitest';

import { assemblePrompt, normalizeInstruction } from './ai-instructions.js';

describe('AI instructions', () => {
  it('returns the base text as is without instructions', () => {
    expect(assemblePrompt({ base: 'Base', extra: '  ', override: null })).toBe('Base');
  });

  it('adds the instructions at the end in a delimited block', () => {
    const prompt = assemblePrompt({
      base: 'Base',
      extra: ' Be brief. ',
      override: null,
    });
    expect(prompt.startsWith("Base\n\n## Founder's instructions")).toBe(true);
    expect(prompt.endsWith('<instructions>\nBe brief.\n</instructions>')).toBe(true);
    expect(assemblePrompt({ base: 'Base', extra: 'x', override: null })).toContain(
      "## Founder's instructions",
    );
  });

  it('replaces the base text in advanced mode, instructions included', () => {
    expect(assemblePrompt({ base: 'Base', extra: null, override: 'Other' })).toBe('Other');
    expect(
      assemblePrompt({ base: 'Base', extra: 'x', override: 'Other' }).startsWith('Other\n\n'),
    ).toBe(true);
  });

  it('gives the same prompt on every call (cache)', () => {
    const input = { base: 'Base', extra: 'x', override: null };
    expect(assemblePrompt(input)).toBe(assemblePrompt(input));
  });

  it('normalises empty texts', () => {
    expect(normalizeInstruction('\r\n  ')).toBeNull();
    expect(normalizeInstruction(null)).toBeNull();
    expect(normalizeInstruction(' a\r\nb ')).toBe('a\nb');
  });
});
