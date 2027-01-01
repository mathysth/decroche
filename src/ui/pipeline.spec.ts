import { describe, expect, it } from 'vitest';

import { at } from './lead-fixture';
import { moveTo, stepOf, stepOfStatuses, steps } from './pipeline';

const step = (key: string) => steps.value.find((item) => item.key === key)!;

describe('a client’s stages', () => {
  it('puts each status in a stage', () => {
    expect(stepOf('to_call').key).toBe('new');
    expect(stepOf('no_answer').key).toBe('contacted');
    expect(stepOf('call_back').key).toBe('contacted');
    expect(stepOf('do_not_contact').lost).toBe(true);
    expect(stepOf('emailed').key).toBe('contacted');
    expect(stepOfStatuses(['no_answer', 'call_back', 'emailed'])?.key).toBe('contacted');
    expect(stepOfStatuses(['call_back'])).toBeNull();
  });

  it('asks for the call outcome on a first contact', () => {
    expect(moveTo({ status: 'to_call', nextActionAt: null }, step('contacted'))).toEqual({
      log: true,
    });
  });

  it('keeps the callback when a client goes back to “Contacted”', () => {
    expect(moveTo({ status: 'interested', nextActionAt: at(25) }, step('contacted'))).toEqual({
      log: false,
      status: 'call_back',
      exact: true,
    });
    expect(moveTo({ status: 'interested', nextActionAt: null }, step('lost'))).toMatchObject({
      status: 'not_interested',
    });
  });
});
