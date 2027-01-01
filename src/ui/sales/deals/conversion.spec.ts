import { describe, expect, it } from 'vitest';

import type { StatusRole } from '../../../shared/statuses';
import { conversion } from './conversion';

const of = (...roles: StatusRole[]) => conversion(roles.map((role) => ({ role })));

describe('conversion', () => {
  it('counts neither those never contacted nor the free statuses', () => {
    expect(
      of('to_call', 'custom', 'converted', 'interested', 'not_interested', 'call_back'),
    ).toEqual({
      contacted: 4,
      converted: 1,
      percent: 25,
    });
  });
  it('nobody to count: zero', () => {
    expect(of('to_call')).toEqual({ contacted: 0, converted: 0, percent: 0 });
  });
});
