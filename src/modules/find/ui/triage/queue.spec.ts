import { describe, expect, it } from 'vitest';

import type { DiscoveryItem } from '../../shared/types';
import { nextAfter, queueOf } from './queue';

const item = (
  id: number,
  verdict: 'qualified' | 'to_check' | 'not_qualified' | null,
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
  it('puts the best first and the unchecked ones last', () => {
    const queue = queueOf([
      item(1, null, { verifyState: 'error' }),
      item(2, 'to_check', { fitScore: 90 }),
      item(3, 'qualified', { fitScore: 70 }),
      item(4, 'qualified', { fitScore: 85 }),
    ]);
    expect(queue.map(({ id }) => id)).toEqual([4, 3, 2, 1]);
  });

  it('leaves aside what is decided, being checked or doesn’t fit', () => {
    expect(
      queueOf([
        item(1, 'qualified', { status: 'accepted' }),
        item(2, null, { verifyState: 'running' }),
        item(3, 'not_qualified'),
      ]),
    ).toEqual([]);
  });
});

describe('nextAfter', () => {
  it('moves forward, then goes back when it was the last one', () => {
    const queue = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(nextAfter(queue, 1)).toEqual({ id: 2 });
    expect(nextAfter(queue, 3)).toEqual({ id: 2 });
    expect(nextAfter([{ id: 1 }], 1)).toBeNull();
  });
});
