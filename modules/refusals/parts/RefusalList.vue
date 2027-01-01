<script setup>
/** Refusals: who, when and what they said */
import { computed, ref } from 'vue';
import { ago, t } from 'decroche';

import { comparable, isWorking } from '../refusals.js';
import { quoted } from '../store.js';
import Person from './Person.vue';

const props = defineProps({ rows: Array });

const HOW = {
  call: t('on the phone'),
  email_reply: t('by email'),
  manual: t('noted by hand'),
};
const FIRST = 5;
/** Beyond this, searching is faster than reading */
const SEARCH_FROM = 12;
const all = ref(false);
const query = ref('');
const found = computed(() =>
  props.rows.filter(({ client, note, summary, quote }) =>
    comparable([client.name, client.city, note, summary, quote].join(' ')).includes(
      comparable(query.value),
    ),
  ),
);
const shown = computed(() => (all.value ? found.value : found.value.slice(0, FIRST)));
</script>

<template>
  <div>
    <input
      v-if="rows.length >= SEARCH_FROM"
      v-model="query"
      type="search"
      :placeholder="t('Search by name, city or word')"
      :aria-label="t('Search these refusals')"
      autocomplete="off"
    />
    <ul class="list-plain">
      <Person
        v-for="row in shown"
        :key="row.id"
        :client="row.client"
        :facts="[row.client.city, HOW[row.source], ago(row.refusedAt)]"
      >
        <p>{{ row.summary ?? row.note }}</p>
        <p v-if="row.quote" class="muted">{{ quoted(row.quote) }}</p>
        <p v-if="isWorking(row)" class="muted small">{{ t('Looking for the reason…') }}</p>
        <p v-else-if="row.failure" class="danger-text small">{{ t(row.failure) }}</p>
        <details v-if="row.summary">
          <summary class="muted small">{{ t('Your note') }}</summary>
          <RichText :value="row.note" />
        </details>
      </Person>
    </ul>
    <p v-if="!found.length" class="muted" role="status">{{ t('No refusals with these words.') }}</p>
    <button v-if="shown.length < found.length" type="button" class="link" @click="all = true">
      {{ t('See all {count} refusals', { count: found.length }) }}
    </button>
  </div>
</template>

<style scoped>
summary {
  width: fit-content;
  cursor: pointer;
}
</style>
