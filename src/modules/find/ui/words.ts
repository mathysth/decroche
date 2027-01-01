/**
 * How a search is told: “12 places to sort”, “I'm searching, 8 found”. It speaks like someone who has been asked to
 * search. Pure functions, tested in words.spec.ts.
 */

import {
  currentLocale,
  EVERY_KIND,
  formatter,
  isSingular,
  kindChoices,
  leadKind,
  plural,
  tr,
  trServer,
} from '../../../sdk/ui';
import type {
  DiscoveryCostEstimate,
  DiscoveryItem,
  DiscoveryPlan,
  DiscoverySearchDetail,
  DiscoverySearchStatus,
  DiscoverySearchSummary,
} from '../shared/types';

type Counts = DiscoverySearchSummary['counts'];
type SearchLike = Pick<DiscoverySearchSummary, 'status' | 'counts' | 'progress'>;

export const isActive = (status: DiscoverySearchStatus): boolean =>
  status === 'queued' || status === 'running';

/** Cut off before the end: it can resume */
export const isHalted = (status: DiscoverySearchStatus): boolean =>
  ['stopped', 'stopped_budget', 'interrupted', 'error'].includes(status);

/** The server stopped at the spend set for this search, not at the month's budget */
export const hitItsCap = (search: Pick<DiscoverySearchSummary, 'status' | 'error'>): boolean =>
  search.status === 'stopped_budget' && !!search.error?.startsWith('Search cap');

/** Estimated price to verify `count` more places, at the rate announced for the search */
export const checkingCost = (
  { highUsd, candidates }: Pick<DiscoveryCostEstimate, 'highUsd' | 'candidates'>,
  count: number,
): number => (highUsd / Math.max(1, candidates)) * count;

/**
 * Its maximum spend is reached: resuming it would stop it immediately. The server stops a little earlier, as soon as
 * the next call no longer fits: until there is enough again to pay for one (at most the price of three places), it
 * still is.
 */
export const isSpent = (
  search: Pick<DiscoverySearchDetail, 'status' | 'error' | 'costUsd' | 'estimate'>,
): boolean =>
  search.costUsd + (hitItsCap(search) ? checkingCost(search.estimate, 3) : 0) >=
  search.estimate.capUsd;

/** It searches for nothing new: it rereads places already found */
const isRechecking = (progress: string | null) => !!progress?.startsWith('Checking again');

/** Places to sort one by one: those that don't suit and those it is still verifying aren't included */
export const toSort = (counts: Counts): number =>
  Math.max(0, counts.pending - counts.notQualified - counts.verifying);

/** The numbers follow what has just been decided on screen, without waiting for the server */
export function countsAfter(counts: Counts, items: readonly DiscoveryItem[]): Counts {
  const pending = items.filter((item) => item.status === 'pending');
  const verdict = (status: string) =>
    pending.filter((item) => item.qualification?.status === status).length;
  const verifying = pending.filter(
    ({ verifyState, qualification }) =>
      (verifyState === 'queued' || verifyState === 'running') &&
      qualification?.status !== 'not_qualified',
  ).length;
  return {
    ...counts,
    pending: pending.length,
    accepted: items.filter((item) => item.status === 'accepted').length,
    rejected: items.filter((item) => item.status === 'rejected').length,
    toReview: verdict('to_check'),
    notQualified: verdict('not_qualified'),
    verifying,
  };
}

export interface SearchState {
  text: string;
  /** An action is expected: review the plan, sort */
  waiting: boolean;
}

/** What it is doing right now, in three words */
function doing({ status, counts, progress }: SearchLike): string {
  if (status === 'queued') return tr('Starting soon');
  if (isRechecking(progress)) return tr('Checking again');
  return counts.qualified
    ? tr('Looking, {found}', { found: plural(counts.qualified, 'found', 'found') })
    : tr('Looking');
}

export function stateOf(search: SearchLike): SearchState {
  const { status, counts } = search;
  if (status === 'draft') return { text: tr('Plan to check'), waiting: true };
  const left = toSort(counts);
  if (isActive(status)) return { text: doing(search), waiting: left > 0 };
  if (left) return { text: plural(left, 'place to sort', 'places to sort'), waiting: true };
  if (counts.accepted) return { text: plural(counts.accepted, 'kept', 'kept'), waiting: false };
  if (isHalted(status)) return { text: tr('Stopped early'), waiting: false };
  return { text: counts.total ? tr('Nothing kept') : tr('Nothing found'), waiting: false };
}

/** What is waiting for an action first, then what is running, then the rest, from most recent to oldest */
export function byAttention<T extends SearchLike>(searches: readonly T[]): T[] {
  const rank = (search: T) => (stateOf(search).waiting ? 0 : isActive(search.status) ? 1 : 2);
  return [...searches].sort((a, b) => rank(a) - rank(b));
}

/** “Tour 2 : vérification 3 / 12” → [3, 12] */
function checked(progress: string | null): [number, number] | null {
  const [, done, total] = /: verification (\d+) \/ (\d+)$/.exec(progress ?? '') ?? [];
  return total ? [Number(done), Number(total)] : null;
}

/**
 * Where it stands, from 0 to 1: how much matches out of what was asked. It can finish before 1, when it no longer finds
 * anything new. If it is only rereading, it's the places reread.
 */
export function progressShare({
  counts,
  progress,
  targetCount,
}: Pick<DiscoverySearchSummary, 'counts' | 'progress' | 'targetCount'>): number {
  const [done, total] = (isRechecking(progress) && checked(progress)) || [
    counts.qualified,
    targetCount,
  ];
  return Math.min(1, done / Math.max(1, total));
}

/** What the server notes while it searches, said in the first person; `stopping`: it has been asked to stop */
export function progressText(
  { status, progress }: Pick<DiscoverySearchSummary, 'status' | 'progress'>,
  stopping: boolean,
): string {
  const waiting = status === 'queued';
  if (stopping)
    return waiting
      ? tr('No worries, I won’t start.')
      : tr('I’ll finish what I’m reading, then stop.');
  // One search at a time, across all accounts: it can take a while
  if (waiting) return tr('I’ll get to it as soon as I’m free.');
  const reading = checked(progress);
  if (reading) {
    const [done, total] = reading;
    return isRechecking(progress)
      ? tr('Checking again: {done} of {total}.', { done, total })
      : tr('Checking what I found: {done} of {total}.', { done, total });
  }
  return progress?.startsWith('Free sources')
    ? tr('Looking through the free place databases first.')
    : tr('Looking for places that match.');
}

/** What it says when it has finished, or why it stopped; null if there is nothing to add to the number found */
export function outcomeText(
  search: Pick<DiscoverySearchSummary, 'status' | 'error' | 'progress'>,
): string | null {
  if (search.status === 'stopped') return tr('I stopped, like you asked.');
  if (search.status === 'stopped_budget')
    return hitItsCap(search)
      ? tr('I’ve spent everything you gave me, so I’ve stopped.')
      : tr('This month’s budget is spent, so I’ve stopped.');
  if (isHalted(search.status)) return trServer(search.error) ?? tr('I got cut off before the end.');
  const missed = /^Target not reached: (\d+) of (\d+)/.exec(search.progress ?? '');
  if (missed)
    return tr('I’ve got {found} of the {target} you asked for, and I’m not finding anything new.', {
      found: missed[1],
      target: missed[2],
    });
  const failed = /^Second check finished: (\d+)/.exec(search.progress ?? '');
  if (failed)
    return tr('I checked again. There {count:is|are} still {count} I can’t check.', {
      count: failed[1],
    });
  if (search.progress?.startsWith('Second check finished'))
    return tr('I’ve checked everything again.');
  return null;
}

/** What it brings back: “I looked at 40 places, 23 match.” Those it couldn't read don't count. */
export function foundText(items: readonly Pick<DiscoveryItem, 'status' | 'qualification'>[]) {
  if (!items.length) return tr('I found nothing. Try a wider area, or drop a criterion.');
  const unknown = items.filter(({ status }) => status !== 'duplicate' && status !== 'blocked');
  if (!unknown.length) return tr('I only found places you already know.');

  const read = unknown.flatMap(({ qualification }) => qualification?.status ?? []);
  const count = read.length;
  if (!count)
    return tr('I found {count} {count:place|places}, but couldn’t check {count:it|them}.', {
      count: unknown.length,
    });
  const matching = read.filter((verdict) => verdict === 'qualified').length;
  if (matching)
    return tr('I looked at {seen}, {found}.', {
      seen: plural(count, 'place'),
      found: plural(matching, 'matches', 'match'),
    });
  return read.includes('to_check')
    ? tr(
        'I looked at {count} {count:place|places}, but I’m not sure {count:it matches|any of them match}.',
        { count },
      )
    : tr('I looked at {count} {count:place|places}, {count:it doesn’t match|none of them match}.', {
        count,
      });
}

/** How many it is looking for: “25 places” */
export function howMany(count: number, kind: DiscoveryPlan['entityType']): string {
  const kinds = kind === EVERY_KIND ? kindChoices() : [leadKind(kind)];
  const names = (key: 'label' | 'plural') =>
    formatter(currentLocale()).list(
      kinds.map((item) => trServer(item?.[key] ?? kind).toLowerCase()),
      { style: 'long', type: 'disjunction' },
    );
  return `${count} ${names(isSingular(count) ? 'label' : 'plural')}`;
}
