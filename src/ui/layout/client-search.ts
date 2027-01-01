/**
 * A client in ⌘K: the same search as the list's, phrases included (“videos to make”, “interested in Lyon”). The server
 * also searches in the records, hence a two-step response.
 */
import { computed, onUnmounted, ref, watch, type Ref } from 'vue';

import { currentLocale, trServer } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { api } from '../api';
import { ask, matching, type AskContext } from '../clients/ask';
import { byUrgency, now } from '../clients/inbox';
import { leads, leadsLoaded } from '../leads';
import { loadModuleFilters, moduleFilters } from '../modules/registry';
import { steps } from '../pipeline';
import { products } from '../products';
import { accountOptions, isAdmin, loadAccountOptions, me } from '../session';
import { statuses } from '../statuses';
import { tags } from '../tags';

export function useClientSearch(typed: Ref<string>) {
  // Loaded by the Clients page; ⌘K also opens elsewhere
  if (moduleFilters.value.some((filter) => !filter.options().length)) void loadModuleFilters();
  if (isAdmin.value && !accountOptions.value.length)
    void loadAccountOptions().catch(() => undefined);

  const context = computed<AskContext>(() => ({
    leads: leads.value,
    steps: steps.value,
    statuses: statuses.value.map(({ key, label, role }) => ({ key, role, label: trServer(label) })),
    tags: tags.value,
    modules: moduleFilters.value,
    products: products.value,
    people: isAdmin.value ? accountOptions.value : [],
    me: me.value?.id ?? null,
    locale: currentLocale(),
    now: now.value,
  }));
  const asked = computed(() => ask(typed.value, context.value));

  const found = ref<ReadonlySet<number>>(new Set());
  const waiting = ref(false);
  let timer = 0;
  let turn = 0;
  watch(
    () => asked.value.words.join(' '),
    (words) => {
      window.clearTimeout(timer);
      const mine = ++turn;
      // Enter right after another search never opens a client from the previous one
      found.value = new Set();
      waiting.value = words.length > 1;
      if (!waiting.value) return;
      timer = window.setTimeout(async () => {
        // Offline or server busy: the local search is enough
        const list = await api
          .get<LeadSummary[]>(`/leads?q=${encodeURIComponent(words)}`)
          .catch(() => []);
        if (mine !== turn) return;
        found.value = new Set(list.map((lead) => lead.id));
        waiting.value = false;
      }, 160);
    },
  );
  onUnmounted(() => window.clearTimeout(timer));

  const everyone = computed(() => byUrgency(leads.value));
  const clients = computed<LeadSummary[]>(() => {
    const { parts, spoken } = asked.value;
    // “clients”, “les”: nothing to search for
    if (!parts.length && !spoken.length) return [];
    return matching(asked.value, everyone.value, {
      now: now.value,
      found: found.value,
      query: typed.value,
    });
  });
  return { clients, looking: computed(() => waiting.value || !leadsLoaded.value) };
}
