import { describe, expect, it } from 'vitest';

import '../../../testing/trade';

import type { DiscoveryItem, DiscoverySearchSummary } from '../shared/types';
import { isToSort } from './triage/queue';
import {
  byAttention,
  checkingCost,
  countsAfter,
  foundText,
  isSpent,
  outcomeText,
  progressShare,
  progressText,
  stateOf,
  toSort,
} from './words';

const none: DiscoverySearchSummary['counts'] = {
  total: 0,
  pending: 0,
  accepted: 0,
  rejected: 0,
  duplicate: 0,
  blocked: 0,
  qualified: 0,
  toReview: 0,
  notQualified: 0,
  verifying: 0,
};
const search = (
  status: DiscoverySearchSummary['status'],
  counts: Partial<DiscoverySearchSummary['counts']> = {},
  progress: string | null = null,
) => ({ status, progress, counts: { ...none, ...counts } });
const item = (
  status: DiscoveryItem['status'],
  verdict: string | null,
  verifyState: DiscoveryItem['verifyState'] = 'done',
) =>
  ({
    status,
    verifyState,
    qualification: verdict && { status: verdict, reasons: [] },
  }) as unknown as DiscoveryItem;

describe('stateOf', () => {
  it('says where a search stands, and whether an action is expected', () => {
    expect(stateOf(search('draft'))).toEqual({ text: 'Plan to check', waiting: true });
    expect(stateOf(search('running', { qualified: 8 }))).toEqual({
      text: 'Looking, 8 found',
      waiting: false,
    });
    expect(stateOf(search('done', { total: 20, pending: 15, notQualified: 3 })).text).toBe(
      '12 places to sort',
    );
    expect(
      stateOf(search('done', { total: 20, pending: 3, notQualified: 3, accepted: 14 })),
    ).toEqual({ text: '14 kept', waiting: false });
    expect(stateOf(search('interrupted')).text).toBe('Stopped early');
    expect(stateOf(search('done')).text).toBe('Nothing found');
  });

  it('doesn’t count as to sort what is still being checked', () => {
    expect(stateOf(search('running', { pending: 5, verifying: 5 })).waiting).toBe(false);
  });

  it('tells waiting for its turn, searching and rechecking apart', () => {
    expect(stateOf(search('queued', { qualified: 8 }, 'En attente')).text).toBe('Starting soon');
    expect(
      stateOf(search('running', { qualified: 8 }, 'Checking again: verification 1 / 3')).text,
    ).toBe('Checking again');
  });
});

describe('byAttention', () => {
  it('puts what needs an action first, without shuffling the rest', () => {
    const sorted = byAttention([
      { id: 1, ...search('done', { accepted: 2, total: 2 }) },
      { id: 2, ...search('running') },
      { id: 3, ...search('draft') },
      { id: 4, ...search('done', { pending: 2 }) },
    ]);
    expect(sorted.map(({ id }) => id)).toEqual([3, 4, 2, 1]);
  });
});

describe('progressShare', () => {
  const share = (qualified: number, progress: string | null = null) =>
    progressShare({ ...search('running', { qualified }, progress), targetCount: 20 });

  it('counts what matches, and the places rechecked when it is only rechecking', () => {
    expect(share(5, 'Tour 2: verification 3 / 12')).toBe(0.25);
    expect(share(24)).toBe(1);
    expect(share(5, 'Checking again: verification 3 / 4')).toBe(0.75);
  });
});

describe('progressText and outcomeText', () => {
  const running = (progress: string) => ({ status: 'running' as const, progress });

  it('speaks in the first person', () => {
    expect(progressText(running('Tour 2: verification 3 / 12'), false)).toBe(
      'Checking what I found: 3 of 12.',
    );
    expect(progressText(running('Checking again: verification 0 / 4'), false)).toBe(
      'Checking again: 0 of 4.',
    );
    expect(progressText(running('Round 2: looking for candidates (8 / 25 found)'), false)).toBe(
      'Looking for places that match.',
    );
    expect(progressText({ status: 'queued', progress: 'En attente' }, false)).toBe(
      'I’ll get to it as soon as I’m free.',
    );
  });

  it('stops even when the server writes something else in the meantime', () => {
    expect(progressText(running('Tour 2: verification 3 / 12'), true)).toBe(
      'I’ll finish what I’m reading, then stop.',
    );
    expect(progressText({ status: 'queued', progress: 'Stop requested…' }, true)).toBe(
      'No worries, I won’t start.',
    );
  });

  it('says why it stopped', () => {
    const ended = { status: 'done' as const, error: null, progress: null, targetCount: 25 };
    expect(outcomeText(ended)).toBeNull();
    expect(outcomeText({ ...ended, progress: 'Target not reached: 8 of 25 (no new…).' })).toContain(
      'I’ve got 8 of the 25 you asked for',
    );
    expect(
      outcomeText({
        ...ended,
        status: 'stopped_budget',
        error: 'Search cap reached ($3.00 spent out of $3.00).',
      }),
    ).toContain('everything you gave me');
    expect(
      outcomeText({
        ...ended,
        status: 'stopped_budget',
        error: 'This month’s AI budget is used up…',
      }),
    ).toBe('This month’s budget is spent, so I’ve stopped.');
    expect(outcomeText({ ...ended, status: 'error', error: 'API key refused' })).toBe(
      'API key refused',
    );
  });
});

describe('foundText', () => {
  it('counts what was read, not what was found', () => {
    expect(
      foundText([
        item('pending', 'qualified'),
        item('accepted', 'qualified'),
        item('pending', 'not_qualified'),
        item('pending', null, 'queued'),
        item('duplicate', null),
      ]),
    ).toBe('I looked at 3 lieux, 2 correspondent.');
  });

  it('doesn’t say “none of them match” when it doesn’t know', () => {
    expect(foundText([])).toContain('I found nothing');
    expect(foundText([item('duplicate', null), item('blocked', null)])).toBe(
      'I only found places you already know.',
    );
    expect(foundText([item('pending', null, 'queued'), item('pending', null, 'error')])).toBe(
      'I found 2 places, but couldn’t check them.',
    );
    expect(foundText([item('pending', 'to_check'), item('pending', 'not_qualified')])).toBe(
      'I looked at 2 places, but I’m not sure any of them match.',
    );
    expect(foundText([item('pending', 'not_qualified')])).toBe(
      'I looked at 1 place, it doesn’t match.',
    );
  });
});

describe('countsAfter', () => {
  it('follows a decision the server doesn’t know about yet', () => {
    const counts = countsAfter({ ...none, total: 3, pending: 3, qualified: 1 }, [
      item('accepted', 'qualified'),
      item('pending', 'to_check'),
      item('rejected', 'not_qualified'),
    ]);
    expect(counts).toMatchObject({
      total: 3,
      pending: 1,
      accepted: 1,
      rejected: 1,
      qualified: 1,
      toReview: 1,
      notQualified: 0,
    });
  });

  it('leaves the same places to sort as the queue, even after a stop', () => {
    const items = [
      item('pending', 'qualified'),
      item('pending', null, 'error'),
      // Not yet reread, already kept while being verified, and reread although it didn't suit
      item('pending', null, 'queued'),
      item('accepted', null, 'running'),
      item('pending', 'not_qualified', 'queued'),
    ];
    expect(toSort(countsAfter({ ...none, verifying: 3 }, items))).toBe(2);
    expect(items.filter(isToSort)).toHaveLength(2);
  });
});

describe('isSpent', () => {
  const spent = (costUsd: number, capUsd: number, error: string | null) =>
    isSpent({
      status: error ? 'stopped_budget' : 'stopped',
      error,
      costUsd,
      // 10 cents per place
      estimate: { capUsd, highUsd: 4, candidates: 40 },
    } as Parameters<typeof isSpent>[0]);

  it('compares what is spent with the maximum set', () => {
    expect(spent(3.02, 3, null)).toBe(true);
    expect(spent(2.9, 3, null)).toBe(false);
  });

  it('waits for enough to pay for the next step when the server stopped just before the maximum', () => {
    const reached = 'Search cap reached ($2.90 spent out of $3.00).';
    expect(spent(2.9, 3, reached)).toBe(true);
    expect(spent(2.9, 5, reached)).toBe(false);
  });
});

describe('checkingCost', () => {
  it('uses the rate announced for the search', () => {
    expect(checkingCost({ highUsd: 4, candidates: 40 }, 3)).toBeCloseTo(0.3);
    expect(checkingCost({ highUsd: 4, candidates: 0 }, 1)).toBe(4);
  });
});
