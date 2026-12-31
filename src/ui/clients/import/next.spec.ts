import { describe, expect, it } from 'vitest';

import { whereNext } from './next';

describe('whereNext', () => {
  it('mène là où les nouveaux clients attendent, selon la façon de les contacter', () => {
    expect(whereNext('call_first').to).toBe('/clients?filter=new');
    expect(whereNext('email_first').to).toBe('/clients?filter=todo');
  });
});
