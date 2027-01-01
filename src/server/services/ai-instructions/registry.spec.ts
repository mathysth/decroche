import { describe, expect, it } from 'vitest';

import { AI_PROMPT_IDS } from '../../../shared/ai-instructions.js';
import { AI_PROMPTS } from './registry.js';

describe('prompt registry', () => {
  it('gives every prompt a base text', () => {
    for (const id of AI_PROMPT_IDS) {
      const prompt = AI_PROMPTS[id];
      expect(prompt.id).toBe(id);
      expect(prompt.base.length).toBeGreaterThan(200);
    }
  });
});
