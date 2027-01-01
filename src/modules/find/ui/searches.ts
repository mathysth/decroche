/** The searches, shared by the list on the left and the conversation on the right */
import { computed, ref } from 'vue';

import { api, errorMessage, toast, tr } from '../../../sdk/ui';

import type { DiscoverySearchSummary } from '../shared/types';
import { isActive, isHalted } from './words';

export const searches = ref<DiscoverySearchSummary[]>([]);
export const searchesLoaded = ref(false);
export const searchesError = ref('');
/** At least one search is running, or waiting its turn */
export const searching = computed(() => searches.value.some(({ status }) => isActive(status)));

/** Search open on the right: the conversation keeps its row up to date, faster than the list does */
let opened: DiscoverySearchSummary | null = null;

const withOpened = (list: DiscoverySearchSummary[]) =>
  list.map((search) => (search.id === opened?.id ? opened : search));

/** Finished while we were elsewhere: say so, with a way to go there. The one in front of us already shows it. */
function announce({ id, title, prompt, status }: DiscoverySearchSummary): void {
  const name = title || prompt;
  const params = { search: name.length > 60 ? `${name.slice(0, 59).trimEnd()}…` : name };
  const message = isHalted(status)
    ? tr('La recherche « {search} » s’est arrêtée.', params)
    : tr('La recherche « {search} » est finie.', params);
  toast(message, isHalted(status) ? 'danger' : 'ok', 15_000, {
    label: tr('Voir'),
    to: `/find/${id}`,
  });
}

export async function loadSearches(): Promise<void> {
  try {
    const next = withOpened(await api.get<DiscoverySearchSummary[]>('/modules/find/searches'));
    const running = new Set(searches.value.filter((s) => isActive(s.status)).map(({ id }) => id));
    searches.value = next;
    for (const search of next)
      if (running.has(search.id) && !isActive(search.status) && search.id !== opened?.id)
        announce(search);
    searchesError.value = '';
  } catch (e) {
    searchesError.value = errorMessage(e);
  } finally {
    searchesLoaded.value = true;
  }
}

export function showSearch(search: DiscoverySearchSummary): void {
  opened = search;
  searches.value = searches.value.some(({ id }) => id === search.id)
    ? withOpened(searches.value)
    : [search, ...searches.value];
}

export function closeSearch(): void {
  opened = null;
}

export function dropSearch(id: number): void {
  closeSearch();
  searches.value = searches.value.filter((search) => search.id !== id);
}
