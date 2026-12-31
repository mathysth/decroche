/**
 * Quel lieu est ouvert, lequel vient après, et ce qu'on décide. L'adresse suit (`?item=34`), mais le lieu ouvert
 * est retenu ici : la page passe au suivant sans attendre une navigation.
 */
import { computed, reactive, ref, watch, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { tr } from '../../../../sdk/ui';

import type { DiscoveryItem } from '../../shared/types';
import type { Decision, Decisions } from './decisions';
import { nextAfter, queueOf } from './queue';
import { isDecidable, type Table } from './table';

/** De quel côté la carte s'en va */
export type Exit = 'left' | 'right' | 'still';

/** Un double clic, ou un doigt trop rapide, ne décide pas aussi du suivant, qu'on n'a pas encore vu */
const TOO_SOON_MS = 300;

export function useTriage(items: Ref<DiscoveryItem[]>, table: Table, decisions: Decisions) {
  const route = useRoute();
  const router = useRouter();

  const inTable = computed(() => route.query.view !== 'one');
  const queue = computed(() => queueOf(items.value));
  /** Les lieux qu'on parcourt : la file, ou les lignes du tableau dans leur ordre */
  const list = computed(() => (inTable.value ? table.rows.value : queue.value));

  const openId = ref<number | null>(null);
  watch(
    [() => route.query.item, () => route.query.view],
    ([item]) => (openId.value = Number(item) || null),
    { immediate: true },
  );
  const current = computed(
    () =>
      items.value.find(({ id }) => id === openId.value) ??
      (inTable.value ? null : (queue.value[0] ?? null)),
  );
  // Un lieu ouvert le reste : un nouveau venu mieux noté ne prend pas sa place sous les yeux
  watch(current, (item) => item && (openId.value = item.id), { immediate: true });

  const exit = ref<Exit>('still');
  let shownAt = 0;
  function show(item: DiscoveryItem | null, leaving: Exit = 'still'): void {
    exit.value = leaving;
    shownAt = Date.now();
    openId.value = item?.id ?? null;
    void router.replace({ query: { ...route.query, item: item ? String(item.id) : undefined } });
  }

  /* ---- Décider, puis passer au suivant qui reste à trier. Rend faux si le geste ne veut rien dire ici. ---- */
  function decide(kind: Decision['kind']): boolean {
    const item = current.value;
    if (!item || Date.now() - shownAt < TOO_SOON_MS) return false;
    if (!(kind === 'accepted' ? isDecidable(item) : item.status === 'pending')) return false;
    const left = list.value.filter(({ id, status }) => status === 'pending' || id === item.id);
    const next = nextAfter(left, item.id);
    decisions.decide(kind, [item]);
    show(next, kind === 'accepted' ? 'right' : 'left');
    return true;
  }
  function undo(): boolean {
    const [first] = decisions.undo();
    if (first && (current.value || !inTable.value)) show(first);
    return !!first;
  }
  function step(delta: 1 | -1): boolean {
    const index = list.value.findIndex(({ id }) => id === current.value?.id);
    const next = index < 0 ? list.value[0] : list.value[index + delta];
    if (next) show(next);
    return !!next;
  }

  /* ---- « 3 sur 12 » : ceux qu'on vient de trier comptent encore ---- */
  const seen = reactive(new Set<number>());
  watch(queue, (waiting) => waiting.forEach(({ id }) => seen.add(id)), { immediate: true });
  const place = computed(() => {
    const index = list.value.findIndex(({ id }) => id === current.value?.id);
    const done = inTable.value ? 0 : seen.size - queue.value.length;
    return {
      place:
        index < 0
          ? ''
          : tr('{done} sur {total}', { done: done + index + 1, total: done + list.value.length }),
      first: index <= 0,
      last: index < 0 ? !list.value.length : index === list.value.length - 1,
    };
  });

  return { inTable, current, exit, show, decide, undo, step, place };
}
