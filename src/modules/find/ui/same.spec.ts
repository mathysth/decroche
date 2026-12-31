import { describe, expect, it } from 'vitest';

import type { DiscoverySearchDetail } from '../shared/types';
import { keepSame } from './same';

const search = (names: string[], geography = 'Lyon') =>
  ({
    plan: { geography },
    items: names.map((name, id) => ({ id, name })),
  }) as unknown as DiscoverySearchDetail;

describe('keepSame', () => {
  it('garde les lieux et le plan qui n’ont pas changé', () => {
    const before = search(['Alma', 'Halle']);
    const next = keepSame(before, search(['Alma', 'Halle Ouest', 'Domaine']));
    expect(next.items[0]).toBe(before.items[0]);
    expect(next.items.map(({ name }) => name)).toEqual(['Alma', 'Halle Ouest', 'Domaine']);
    expect(next.plan).toBe(before.plan);
  });

  it('prend le nouveau plan quand il a changé', () => {
    expect(keepSame(search([]), search([], 'Paris')).plan.geography).toBe('Paris');
    const first = search(['Alma']);
    expect(keepSame(null, first)).toBe(first);
  });
});
