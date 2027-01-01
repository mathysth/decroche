import { describe, expect, it } from 'vitest';

import { whereNext } from './next';

describe('whereNext', () => {
  it('leads to where the new clients are waiting, depending on how you contact them', () => {
    expect(whereNext('call_first').to).toBe('/clients?filter=new');
    expect(whereNext('email_first').to).toBe('/clients?filter=todo');
  });
});
