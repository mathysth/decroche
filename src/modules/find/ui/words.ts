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
  search.status === 'stopped_budget' && !!search.error?.startsWith('Plafond de la recherche');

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
const isRechecking = (progress: string | null) => !!progress?.startsWith('Revérification');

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
      qualification?.status !== 'non_qualifie',
  ).length;
  return {
    ...counts,
    pending: pending.length,
    accepted: items.filter((item) => item.status === 'accepted').length,
    rejected: items.filter((item) => item.status === 'rejected').length,
    toReview: verdict('a_verifier'),
    notQualified: verdict('non_qualifie'),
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
  if (status === 'queued') return tr('Je m’y mets bientôt');
  if (isRechecking(progress)) return tr('Je revérifie');
  return counts.qualified
    ? tr('Je cherche, {found}', { found: plural(counts.qualified, 'trouvé') })
    : tr('Je cherche');
}

export function stateOf(search: SearchLike): SearchState {
  const { status, counts } = search;
  if (status === 'draft') return { text: tr('Plan à relire'), waiting: true };
  const left = toSort(counts);
  if (isActive(status)) return { text: doing(search), waiting: left > 0 };
  if (left) return { text: plural(left, 'lieu à trier', 'lieux à trier'), waiting: true };
  if (counts.accepted) return { text: plural(counts.accepted, 'gardé'), waiting: false };
  if (isHalted(status)) return { text: tr('Arrêtée avant la fin'), waiting: false };
  return { text: counts.total ? tr('Rien gardé') : tr('Rien trouvé'), waiting: false };
}

/** What is waiting for an action first, then what is running, then the rest, from most recent to oldest */
export function byAttention<T extends SearchLike>(searches: readonly T[]): T[] {
  const rank = (search: T) => (stateOf(search).waiting ? 0 : isActive(search.status) ? 1 : 2);
  return [...searches].sort((a, b) => rank(a) - rank(b));
}

/** “Tour 2 : vérification 3 / 12” → [3, 12] */
function checked(progress: string | null): [number, number] | null {
  const [, done, total] = /: vérification (\d+) \/ (\d+)$/.exec(progress ?? '') ?? [];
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
      ? tr('D’accord, je ne m’y mets pas.')
      : tr('Je finis ce que je lis et je m’arrête.');
  // One search at a time, across all accounts: it can take a while
  if (waiting) return tr('Je m’y mets dès que j’ai les mains libres.');
  const reading = checked(progress);
  if (reading) {
    const [done, total] = reading;
    return isRechecking(progress)
      ? tr('Je revérifie : {done} sur {total}.', { done, total })
      : tr('Je vérifie ce que j’ai trouvé : {done} sur {total}.', { done, total });
  }
  return progress?.startsWith('Sources gratuites')
    ? tr('Je regarde d’abord dans les bases de lieux gratuites.')
    : tr('Je cherche des lieux qui correspondent.');
}

/** What it says when it has finished, or why it stopped; null if there is nothing to add to the number found */
export function outcomeText(
  search: Pick<DiscoverySearchSummary, 'status' | 'error' | 'progress'>,
): string | null {
  if (search.status === 'stopped') return tr('Je me suis arrêté, comme demandé.');
  if (search.status === 'stopped_budget')
    return hitItsCap(search)
      ? tr('J’ai dépensé tout ce que tu m’avais donné, je m’arrête là.')
      : tr('Le budget du mois est dépensé, je m’arrête là.');
  if (isHalted(search.status)) return trServer(search.error) ?? tr('J’ai été coupé avant la fin.');
  const missed = /^Objectif non atteint : (\d+) sur (\d+)/.exec(search.progress ?? '');
  if (missed)
    return tr('J’en ai {found} sur les {target} demandés, et je ne vois plus rien de nouveau.', {
      found: missed[1],
      target: missed[2],
    });
  const failed = /^Revérification terminée : (\d+)/.exec(search.progress ?? '');
  if (failed)
    return tr('J’ai revérifié. Il en reste {count} que je n’arrive pas à vérifier.', {
      count: failed[1],
    });
  if (search.progress?.startsWith('Revérification terminée')) return tr('J’ai tout revérifié.');
  return null;
}

/** What it brings back: “I looked at 40 places, 23 match.” Those it couldn't read don't count. */
export function foundText(items: readonly Pick<DiscoveryItem, 'status' | 'qualification'>[]) {
  if (!items.length) return tr('Je n’ai rien trouvé. Élargis la zone, ou enlève un critère.');
  const unknown = items.filter(({ status }) => status !== 'duplicate' && status !== 'blocked');
  if (!unknown.length) return tr('Je n’ai trouvé que des lieux que tu connais déjà.');

  const read = unknown.flatMap(({ qualification }) => qualification?.status ?? []);
  const count = read.length;
  if (!count)
    return tr('J’ai trouvé {count} {count:lieu|lieux}, sans pouvoir {count:le|les} vérifier.', {
      count: unknown.length,
    });
  const matching = read.filter((verdict) => verdict === 'qualifie').length;
  if (matching)
    return tr('J’ai regardé {seen}, {found}.', {
      seen: plural(count, 'lieu', 'lieux'),
      found: plural(matching, 'correspond', 'correspondent'),
    });
  return read.includes('a_verifier')
    ? tr(
        'J’ai regardé {count} {count:lieu|lieux}, sans être sûr qu’{count:il corresponde|un seul corresponde}.',
        { count },
      )
    : tr(
        'J’ai regardé {count} {count:lieu|lieux}, {count:il ne correspond pas|aucun ne correspond}.',
        { count },
      );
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
