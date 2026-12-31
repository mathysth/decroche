<script setup lang="ts">
/** « Qui j'ai appelé, et quel jour ? » : les appels d'une personne, du plus récent au plus ancien */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState, SectionPage, UiSegmented } from '../../../sdk/components';
import {
  STATS_TIME_ZONE,
  api,
  CALL_OUTCOME_LABELS,
  capitalize,
  currentLocale,
  errorMessage,
  formatter,
  leadName,
  plural,
  tr,
  trServer,
} from '../../../sdk/ui';

import { STATS_PERIOD_LABELS, STATS_PERIODS, type PersonCalls } from '../shared/stats';

const props = defineProps<{ person: string }>();
const route = useRoute();
const router = useRouter();

const PERIODS = STATS_PERIODS.map((value) => ({ value, label: STATS_PERIOD_LABELS[value] }));
const period = computed(() => STATS_PERIODS.find((known) => known === route.query.period) ?? '7d');
const queryOf = (value: string) => (value === '7d' ? {} : { period: value });

const calls = ref<PersonCalls | null>(null);
const error = ref('');
/** Numéro de la dernière lecture : la plus lente ne l'emporte pas */
let latest = 0;
async function load(): Promise<void> {
  const current = ++latest;
  error.value = '';
  try {
    const fresh = await api.get<PersonCalls>(
      `/modules/call-stats/${props.person}?period=${period.value}`,
    );
    if (current === latest) calls.value = fresh;
  } catch (e) {
    if (current === latest) error.value = errorMessage(e);
  }
}
watch([period, () => props.person], load, { immediate: true });

const text = computed(() => {
  if (!calls.value?.counts.total) return undefined;
  const { total, leads } = calls.value.counts;
  return tr('{calls}, {clients}.', {
    calls: plural(total, 'appel'),
    clients: plural(leads, 'client différent', 'clients différents'),
  });
});

const fmt = formatter(currentLocale());
const dayTitle = (day: string) =>
  capitalize(
    fmt.date(
      `${day}T12:00:00Z`,
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
      { timeZone: 'UTC' },
    ),
  );
/** À l'heure de Paris, comme les jours */
const timeOf = (at: string) =>
  fmt.date(at, { hour: '2-digit', minute: '2-digit' }, { timeZone: STATS_TIME_ZONE });
</script>

<template>
  <SectionPage
    :title="
      calls ? tr('Appels passés par {name}', { name: trServer(calls.name) }) : tr('Appels passés')
    "
    :text="text"
    :back="{
      to: router.resolve({ path: '/sales/calls', query: queryOf(period) }).fullPath,
      label: tr('Appels passés'),
    }"
  >
    <UiSegmented
      :model-value="period"
      :options="PERIODS"
      :label="tr('Période')"
      class="period"
      @update:model-value="router.replace({ query: queryOf($event) })"
    />

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <span v-else-if="!calls" class="skeleton" aria-busy="true"></span>
    <EmptyState
      v-else-if="!calls.days.length"
      :title="
        calls.period === 'today'
          ? tr('Aucun appel aujourd’hui')
          : tr('Aucun appel sur cette période')
      "
    />
    <template v-else>
      <section v-for="{ day, calls: list } in calls.days" :key="day">
        <h2 class="section-title">
          {{ dayTitle(day) }} <span class="muted num">{{ plural(list.length, 'appel') }}</span>
        </h2>
        <ul class="list-plain">
          <li v-for="call in list" :key="call.id" class="call">
            <time class="muted num" :datetime="call.at">{{ timeOf(call.at) }}</time>
            <div class="who">
              <p>
                <RouterLink
                  v-if="call.canOpen"
                  :to="`/clients/${call.lead.id}/discussion`"
                  class="link"
                  >{{ leadName(call.lead) }}</RouterLink
                >
                <b v-else>{{ leadName(call.lead) }}</b>
                <span v-if="call.city" class="muted city">{{ call.city }}</span>
              </p>
              <p v-if="call.note" class="note">{{ call.note }}</p>
            </div>
            <span class="outcome">
              <i class="status-dot" :class="{ interested: call.outcome === 'interesse' }"></i
              >{{ CALL_OUTCOME_LABELS[call.outcome] }}
            </span>
          </li>
        </ul>
      </section>
      <p class="muted small foot">
        {{ tr('Un appel annulé ne compte pas. Les jours et les heures sont ceux de Paris.') }}
      </p>
    </template>
  </SectionPage>
</template>

<style scoped>
.period {
  margin-bottom: var(--s6);
}

.skeleton {
  height: 300px;
  border-radius: var(--r-lg);
}

.section-title span {
  margin-left: var(--s2);
  font-size: var(--fs-14);
  font-weight: 400;
}

.call {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) max-content;
  align-items: baseline;
  gap: var(--s1) var(--s3);
  padding: var(--s3) 0;
  border-bottom: 1px solid var(--line);
}

.who {
  overflow-wrap: anywhere;
}

.who .link,
.who b {
  font-weight: 550;
}

.city {
  margin-left: var(--s2);
  font-size: var(--fs-14);
}

.note {
  margin-top: 2px;
  color: var(--text-2);
  font-size: var(--fs-15);
  white-space: pre-line;
}

.outcome {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: var(--fs-14);
}

.outcome .status-dot {
  color: var(--muted);
}

.outcome .interested {
  color: var(--st-interesse);
}

.foot {
  margin-top: var(--s6);
}

@media (max-width: 640px) {
  .call {
    grid-template-columns: 52px minmax(0, 1fr);
  }

  .outcome {
    grid-column: 2;
  }
}
</style>
