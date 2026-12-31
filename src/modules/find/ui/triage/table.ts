/** Tous les candidats dans un tableau : filtres, mots cherchés, tri, sélection. Pur, testé dans table.spec.ts. */
import { computed, ref, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';

import { createSearch, tr } from '../../../../sdk/ui';

import type { DiscoveryItem } from '../../shared/types';
import { byPromise, isToSort } from './queue';

type Filed = Pick<DiscoveryItem, 'status' | 'verifyState' | 'qualification'>;

/** Hors exécution, « en attente » et « en cours » sont des vérifications coupées : elles se refont aussi */
export const isUnverified = (
  { verifyState }: Pick<DiscoveryItem, 'verifyState'>,
  active: boolean,
): boolean => verifyState === 'error' || (!active && verifyState !== 'done');

export const FILTERS = [
  { key: 'all', label: tr('Tous'), test: () => true },
  { key: 'review', label: tr('À trier'), test: (item: Filed) => isToSort(item) },
  {
    key: 'errors',
    label: tr('Pas vérifiés'),
    test: (item: Filed, active: boolean) => item.status === 'pending' && isUnverified(item, active),
  },
  {
    key: 'not_qualified',
    label: tr('Ne conviennent pas'),
    test: ({ status, qualification }: Filed) =>
      status === 'pending' && qualification?.status === 'non_qualifie',
  },
  {
    key: 'accepted',
    label: tr('Gardés'),
    test: ({ status }: Filed) => status === 'accepted',
  },
  {
    key: 'rejected',
    label: tr('Écartés'),
    test: ({ status }: Filed) => status === 'rejected',
  },
  {
    key: 'other',
    label: tr('Déjà connus'),
    test: ({ status }: Filed) => status === 'duplicate' || status === 'blocked',
  },
] as const;
export type Filter = (typeof FILTERS)[number]['key'];

export const parseFilter = (value: unknown): Filter =>
  FILTERS.find(({ key }) => key === value)?.key ?? 'all';

export interface Sort {
  key: 'promise' | 'name' | 'score';
  reversed: boolean;
}
const STATUS_RANK = { pending: 0, accepted: 1, rejected: 2, duplicate: 3, blocked: 3 } as const;
type Sortable = Parameters<typeof byPromise>[0] & Pick<DiscoveryItem, 'name'>;
const COMPARE: Record<Sort['key'], (a: Sortable, b: Sortable) => number> = {
  /** Ce qui reste à décider d'abord, le plus prometteur en tête */
  promise: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byPromise(a, b),
  name: (a, b) => a.name.localeCompare(b.name),
  score: (a, b) => (b.fitScore ?? -1) - (a.fitScore ?? -1) || a.id - b.id,
};
export const sorted = <T extends Sortable>(items: readonly T[], { key, reversed }: Sort): T[] => {
  const list = [...items].sort(COMPARE[key]);
  return reversed ? list.reverse() : list;
};

/** On peut encore le garder ou l'écarter */
export const isDecidable = ({ status }: Pick<DiscoveryItem, 'status'>): boolean =>
  status === 'pending' || status === 'rejected';

/** L'état du tableau survit à l'ouverture d'un candidat : la file suit alors ses lignes, dans leur ordre */
export function useTable(items: Ref<DiscoveryItem[]>, active: Ref<boolean>) {
  const route = useRoute();
  const filter = computed(() => parseFilter(route.query.filter));
  const words = ref('');
  const sort = ref<Sort>({ key: 'promise', reversed: false });
  const picked = ref(new Set<number>());
  watch(filter, () => (picked.value = new Set()));
  /** Où on en était dans le tableau, pour y revenir après avoir ouvert un candidat */
  const view = { top: 0, left: 0 };

  const filters = computed(() =>
    FILTERS.map(({ key, label, test }) => ({
      key,
      label,
      count: items.value.filter((item) => test(item, active.value)).length,
    })).filter(({ key, count }) => count > 0 || key === 'all' || key === filter.value),
  );
  const rows = computed(() => {
    const { test } = FILTERS.find(({ key }) => key === filter.value)!;
    const kept = items.value.filter((item) => test(item, active.value));
    const query = words.value.trim();
    const found = query
      ? createSearch(kept, ({ name, city, website, phone }) => ({
          name,
          city,
          details: [website],
          phones: [phone],
        }))(query)
      : kept;
    return sorted(found, sort.value);
  });
  /** « Tout sélectionner » : les lignes affichées qu'on peut encore garder ou écarter */
  const pickable = computed(() => rows.value.filter(isDecidable).map(({ id }) => id));
  const allPicked = computed(
    () => pickable.value.length > 0 && pickable.value.every((id) => picked.value.has(id)),
  );
  const pickAll = () => (picked.value = new Set(allPicked.value ? [] : pickable.value));
  /** Un lieu choisi puis gardé depuis sa carte ne compte plus */
  const pickedItems = computed(() =>
    items.value.filter((item) => picked.value.has(item.id) && isDecidable(item)),
  );

  return {
    filter,
    filters,
    words,
    sort,
    rows,
    picked,
    pickable,
    allPicked,
    pickAll,
    pickedItems,
    view,
  };
}
export type Table = ReturnType<typeof useTable>;
