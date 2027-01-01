import { describe, expect, it } from 'vitest';

import { keepsStatus } from './statuses.js';

describe('keepsStatus', () => {
  it('keeps the status of an interested prospect to call back or with no answer', () => {
    expect(keepsStatus('interested', 'call_back')).toBe(true);
    expect(keepsStatus('emailed', 'no_answer')).toBe(true);
  });

  it('lets the others change', () => {
    expect(keepsStatus('interested', 'not_interested')).toBe(false);
    expect(keepsStatus('interested', 'to_call')).toBe(false);
    expect(keepsStatus('to_call', 'call_back')).toBe(false);
  });
});
