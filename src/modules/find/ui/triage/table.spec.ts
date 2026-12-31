import { describe, expect, it } from 'vitest';

import type { DiscoveryItem } from '../../shared/types';
import { FILTERS, parseFilter, sorted } from './table';

const item = (
  status: DiscoveryItem['status'],
  verdict: 'qualifie' | 'a_verifier' | 'non_qualifie' | null,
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
  it('range chaque candidat vérifié dans un seul filtre, hors « Tous »', () => {
    expect(filtersOf(item('pending', 'a_verifier'))).toEqual(['review']);
    expect(filtersOf(item('pending', 'non_qualifie'))).toEqual(['not_qualified']);
    expect(filtersOf(item('accepted', 'a_verifier'))).toEqual(['accepted']);
    expect(filtersOf(item('rejected', 'non_qualifie'))).toEqual(['rejected']);
    expect(filtersOf(item('blocked', 'qualifie'))).toEqual(['other']);
  });

  it('compte une vérification coupée comme pas faite, sauf pendant la recherche', () => {
    const cut = item('pending', null, { verifyState: 'queued' });
    expect(filtersOf(cut)).toEqual(['errors']);
    expect(filtersOf(cut, true)).toEqual([]);
  });

  it('montre tout quand l’adresse ne dit rien', () => {
    expect(parseFilter('accepted')).toBe('accepted');
    expect(parseFilter('nope')).toBe('all');
    expect(parseFilter(undefined)).toBe('all');
  });
});

describe('sorted', () => {
  const list = [
    item('rejected', 'qualifie', { id: 1, name: 'Château', fitScore: 90 }),
    item('pending', 'a_verifier', { id: 2, name: 'Élysée', fitScore: 70 }),
    item('pending', 'qualifie', { id: 3, name: 'Domaine', fitScore: 60 }),
  ];
  const ids = (key: 'promise' | 'name' | 'score', reversed = false) =>
    sorted(list, { key, reversed }).map(({ id }) => id);

  it('met devant ce qui reste à décider', () => {
    expect(ids('promise')).toEqual([3, 2, 1]);
  });

  it('range par nom ou par note, dans les deux sens', () => {
    expect(ids('name')).toEqual([1, 3, 2]);
    expect(ids('score')).toEqual([1, 2, 3]);
    expect(ids('score', true)).toEqual([3, 2, 1]);
  });
});
