import { describe, expect, it } from 'vitest';

import type { DiscoveryItem } from '../../shared/types';
import { nextAfter, queueOf } from './queue';

const item = (
  id: number,
  verdict: 'qualifie' | 'a_verifier' | 'non_qualifie' | null,
  extra: Partial<DiscoveryItem> = {},
) =>
  ({
    id,
    status: 'pending',
    verifyState: 'done',
    fitScore: null,
    qualification: verdict && { status: verdict, reasons: [] },
    ...extra,
  }) as Pick<DiscoveryItem, 'id' | 'status' | 'verifyState' | 'qualification' | 'fitScore'>;

describe('queueOf', () => {
  it('met les meilleurs d’abord et les non vérifiés à la fin', () => {
    const queue = queueOf([
      item(1, null, { verifyState: 'error' }),
      item(2, 'a_verifier', { fitScore: 90 }),
      item(3, 'qualifie', { fitScore: 70 }),
      item(4, 'qualifie', { fitScore: 85 }),
    ]);
    expect(queue.map(({ id }) => id)).toEqual([4, 3, 2, 1]);
  });

  it('laisse de côté ce qui est décidé, en vérification ou ne convient pas', () => {
    expect(
      queueOf([
        item(1, 'qualifie', { status: 'accepted' }),
        item(2, null, { verifyState: 'running' }),
        item(3, 'non_qualifie'),
      ]),
    ).toEqual([]);
  });
});

describe('nextAfter', () => {
  it('avance, puis revient en arrière quand c’était le dernier', () => {
    const queue = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(nextAfter(queue, 1)).toEqual({ id: 2 });
    expect(nextAfter(queue, 3)).toEqual({ id: 2 });
    expect(nextAfter([{ id: 1 }], 1)).toBeNull();
  });
});
