import { describe, expect, it } from 'vitest';

import type { DiscoveryItem } from '../../shared/types';
import { FILTERS, parseFilter, sorted } from './table';

const item = (
  status: DiscoveryItem['status'],
  verdict: 'qualified' | 'to_check' | 'not_qualified' | null,
  extra: Partial<DiscoveryItem> = {},
) =>
  ({
    id: 1,
    name: 'Alma',
    status,
    verifyState: 'done',
    fitScore: 50,
    qualification: verdict && { status: verdict, reasons: [] },
    ...extra,
  }) as DiscoveryItem;
const filtersOf = (candidate: DiscoveryItem, active = false) =>
  FILTERS.filter(({ key, test }) => key !== 'all' && test(candidate, active)).map(({ key }) => key);

describe('FILTERS', () => {
  it('puts each checked candidate in a single filter, apart from “All”', () => {
    expect(filtersOf(item('pending', 'to_check'))).toEqual(['review']);
    expect(filtersOf(item('pending', 'not_qualified'))).toEqual(['not_qualified']);
    expect(filtersOf(item('accepted', 'to_check'))).toEqual(['accepted']);
    expect(filtersOf(item('rejected', 'not_qualified'))).toEqual(['rejected']);
    expect(filtersOf(item('blocked', 'qualified'))).toEqual(['other']);
  });

  it('counts an interrupted check as not done, except during the search', () => {
    const cut = item('pending', null, { verifyState: 'queued' });
    expect(filtersOf(cut)).toEqual(['errors']);
    expect(filtersOf(cut, true)).toEqual([]);
  });

  it('shows everything when the address says nothing', () => {
    expect(parseFilter('accepted')).toBe('accepted');
    expect(parseFilter('nope')).toBe('all');
    expect(parseFilter(undefined)).toBe('all');
  });
});

describe('sorted', () => {
  const list = [
    item('rejected', 'qualified', { id: 1, name: 'Château', fitScore: 90 }),
    item('pending', 'to_check', { id: 2, name: 'Élysée', fitScore: 70 }),
    item('pending', 'qualified', { id: 3, name: 'Domaine', fitScore: 60 }),
  ];
  const ids = (key: 'promise' | 'name' | 'score', reversed = false) =>
    sorted(list, { key, reversed }).map(({ id }) => id);

  it('puts first what is still to be decided', () => {
    expect(ids('promise')).toEqual([3, 2, 1]);
  });

  it('sorts by name or by score, in both directions', () => {
    expect(ids('name')).toEqual([1, 3, 2]);
    expect(ids('score')).toEqual([1, 2, 3]);
    expect(ids('score', true)).toEqual([3, 2, 1]);
  });
});
