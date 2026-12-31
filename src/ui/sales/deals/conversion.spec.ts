import { describe, expect, it } from 'vitest';

import type { StatusRole } from '../../../shared/statuses';
import { conversion } from './conversion';

const of = (...roles: StatusRole[]) => conversion(roles.map((role) => ({ role })));

describe('conversion', () => {
  it('ne compte ni ceux jamais contactés, ni les statuts libres', () => {
    expect(of('a_appeler', 'libre', 'converti', 'interesse', 'pas_interesse', 'rappeler')).toEqual({
      contacted: 4,
      converted: 1,
      percent: 25,
    });
  });
  it('personne à compter : zéro', () => {
    expect(of('a_appeler')).toEqual({ contacted: 0, converted: 0, percent: 0 });
  });
});
