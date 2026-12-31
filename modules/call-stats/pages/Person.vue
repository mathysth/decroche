<script setup>
/** « Qui j'ai appelé, et quel jour ? » : les appels d'une personne, du plus récent au plus ancien */
import { computed } from 'vue';
import { date, t, usePlace } from 'decroche';

import {
  callsText,
  clientsText,
  nameOf,
  parisToday,
  PERIOD_OPTIONS,
  queryOf,
  useCalls,
  usePeriod,
} from '../calls.js';
import { count, groupBy, personOf, within } from '../stats.js';

const { calls, error, reload } = useCalls();
const period = usePeriod();
const place = usePlace();
const person = computed(() => place.value.rest[0] ?? 'none');

const all = computed(() => (calls.value ?? []).filter((call) => personOf(call) === person.value));
const shown = computed(() => within(all.value, period.value, parisToday.value));
const totals = computed(() => count(shown.value));
const days = computed(() => [...groupBy(shown.value, ({ day }) => day)]);

const title = computed(() =>
  all.value.length
    ? t('Appels passés par {name}', { name: nameOf({ key: person.value, name: all.value[0].by }) })
    : t('Appels passés'),
);
const dayTitle = (day) => {
  const text = date(day, 'weekday');
  return text[0].toUpperCase() + text.slice(1);
};
</script>

<template>
  <Page
    :title="title"
    :text="totals.total ? `${callsText(totals.total)}, ${clientsText(totals.clients)}.` : undefined"
    :back="`./${queryOf(period)}`"
  >
    <Segmented v-model="period" :options="PERIOD_OPTIONS" :label="t('Période')" />

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!calls" />
    <Empty
      v-else-if="!days.length"
      :title="
        period === 'today' ? t('Aucun appel aujourd’hui') : t('Aucun appel sur cette période')
      "
    />
    <div v-else>
      <section v-for="[day, list] in days" :key="day">
        <h2 class="section-title">
          {{ dayTitle(day) }} <span class="muted num">{{ callsText(list.length) }}</span>
        </h2>
        <ul class="list-plain">
          <li v-for="call in list" :key="call.id" class="call">
            <time class="muted num" :datetime="call.at">{{ call.time }}</time>
            <div class="who">
              <p>
                <ClientLink v-if="call.open" :id="call.clientId" :name="call.clientName" />
                <b v-else>{{ call.clientName }}</b>
                <span v-if="call.city" class="muted city">{{ call.city }}</span>
              </p>
              <p v-if="call.note" class="note">{{ call.note }}</p>
            </div>
            <span class="outcome">
              <i class="status-dot" :class="{ interested: call.outcome === 'interesse' }"></i
              >{{ t(call.outcomeLabel) }}
            </span>
          </li>
        </ul>
      </section>
      <p class="muted small foot">
        {{ t('Un appel annulé ne compte pas. Les jours et les heures sont ceux de Paris.') }}
      </p>
    </div>
  </Page>
</template>

<style scoped>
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
  color: var(--ok);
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
