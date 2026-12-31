/**
 * Comment une recherche se raconte : « 12 lieux à trier », « Je cherche, 8 trouvés ». Elle parle comme quelqu'un
 * à qui on a demandé de chercher. Fonctions pures, testées dans words.spec.ts.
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

/** Coupée avant la fin : elle peut reprendre */
export const isHalted = (status: DiscoverySearchStatus): boolean =>
  ['stopped', 'stopped_budget', 'interrupted', 'error'].includes(status);

/** Le serveur s'est arrêté à la dépense fixée pour cette recherche, pas au budget du mois */
export const hitItsCap = (search: Pick<DiscoverySearchSummary, 'status' | 'error'>): boolean =>
  search.status === 'stopped_budget' && !!search.error?.startsWith('Plafond de la recherche');

/** Prix estimé pour vérifier `count` lieux de plus, au tarif annoncé pour la recherche */
export const checkingCost = (
  { highUsd, candidates }: Pick<DiscoveryCostEstimate, 'highUsd' | 'candidates'>,
  count: number,
): number => (highUsd / Math.max(1, candidates)) * count;

/**
 * Sa dépense maximum est atteinte : la reprendre l'arrêterait aussitôt. Le serveur s'arrête un peu avant, dès que l'appel
 * suivant ne rentre plus : tant qu'on n'a pas remis de quoi en payer un (au plus le prix de trois lieux), elle l'est encore.
 */
export const isSpent = (
  search: Pick<DiscoverySearchDetail, 'status' | 'error' | 'costUsd' | 'estimate'>,
): boolean =>
  search.costUsd + (hitItsCap(search) ? checkingCost(search.estimate, 3) : 0) >=
  search.estimate.capUsd;

/** Il ne cherche rien de nouveau : il relit des lieux déjà trouvés */
const isRechecking = (progress: string | null) => !!progress?.startsWith('Revérification');

/** Lieux à trier un par un : ceux qui ne conviennent pas et ceux qu'il vérifie encore n'y sont pas */
export const toSort = (counts: Counts): number =>
  Math.max(0, counts.pending - counts.notQualified - counts.verifying);

/** Les nombres suivent ce qui vient d'être décidé à l'écran, sans attendre le serveur */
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
  /** Un geste est attendu : relire le plan, trier */
  waiting: boolean;
}

/** Ce qu'il fait en ce moment, en trois mots */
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

/** Ce qui attend un geste d'abord, puis ce qui tourne, puis le reste, du plus récent au plus ancien */
export function byAttention<T extends SearchLike>(searches: readonly T[]): T[] {
  const rank = (search: T) => (stateOf(search).waiting ? 0 : isActive(search.status) ? 1 : 2);
  return [...searches].sort((a, b) => rank(a) - rank(b));
}

/** « Tour 2 : vérification 3 / 12 » → [3, 12] */
function checked(progress: string | null): [number, number] | null {
  const [, done, total] = /: vérification (\d+) \/ (\d+)$/.exec(progress ?? '') ?? [];
  return total ? [Number(done), Number(total)] : null;
}

/**
 * Où il en est, de 0 à 1 : ce qui correspond sur ce qui est demandé. Il peut finir avant 1, quand il ne trouve plus rien
 * de nouveau. S'il ne fait que relire, ce sont les lieux relus.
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

/** Ce que le serveur note pendant qu'il cherche, dit à la première personne ; `stopping` : on lui a demandé d'arrêter */
export function progressText(
  { status, progress }: Pick<DiscoverySearchSummary, 'status' | 'progress'>,
  stopping: boolean,
): string {
  const waiting = status === 'queued';
  if (stopping)
    return waiting
      ? tr('D’accord, je ne m’y mets pas.')
      : tr('Je finis ce que je lis et je m’arrête.');
  // Une recherche à la fois, tous comptes confondus : ça peut durer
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

/** Ce qu'il dit quand il a fini, ou pourquoi il s'est arrêté ; null s'il n'y a rien à ajouter au nombre trouvé */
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

/** Ce qu'il rapporte : « J'ai regardé 40 lieux, 23 correspondent. » Ceux qu'il n'a pas pu lire ne comptent pas. */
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

/** Combien il en cherche : « 25 lieux » */
export function howMany(count: number, kind: DiscoveryPlan['entityType']): string {
  const kinds = kind === EVERY_KIND ? kindChoices() : [leadKind(kind)];
  const names = (key: 'label' | 'plural') =>
    formatter(currentLocale()).list(
      kinds.map((item) => trServer(item?.[key] ?? kind).toLowerCase()),
      { style: 'long', type: 'disjunction' },
    );
  return `${count} ${names(isSingular(count) ? 'label' : 'plural')}`;
}
