<script setup lang="ts">
/**
 * “Why this one”: each criterion with yes, no or not sure, and the sentence found. What went without saying is
 * collapsed.
 */
import { computed } from 'vue';

import { tr } from '../../../../sdk/ui';

import type { DiscoveryItem } from '../../shared/types';
import { criteriaRows } from './candidate';
import { VERDICTS } from './checks';
import Evidence from './Evidence.vue';
import ToneMark from './ToneMark.vue';
import { inside } from './verdict';

const props = defineProps<{ item: DiscoveryItem }>();

const rows = computed(() => criteriaRows(props.item));
const expected = computed(() =>
  rows.value.filter(({ usual, verdict }) => usual && verdict === 'yes'),
);
const telling = computed(() => rows.value.filter((row) => !expected.value.includes(row)));

/** “In business, rents out rooms, in the requested area” */
const inOneLine = computed(() => {
  const [first, ...others] = expected.value.map(({ label }) => label);
  return [first, ...others.map(inside)].join(', ');
});
</script>

<template>
  <section v-if="rows.length">
    <h3>
      {{ tr('Pourquoi lui') }}
      <small v-if="item.fitScore !== null">{{
        tr('{score} sur 100', { score: item.fitScore })
      }}</small>
    </h3>
    <ul class="list-plain">
      <li v-for="row in telling" :key="row.label"><Evidence :row="row" /></li>
    </ul>
    <details v-if="expected.length">
      <summary><ToneMark v-bind="VERDICTS.yes" />{{ inOneLine }}</summary>
      <div class="expected">
        <Evidence v-for="row in expected" :key="row.label" :row="row" />
      </div>
    </details>
  </section>
</template>

<style scoped>
h3 {
  display: flex;
  align-items: baseline;
  gap: var(--s2);
  margin-bottom: 10px;
}

small {
  color: var(--muted);
  font-size: var(--fs-14);
  font-weight: 400;
}

ul,
.expected {
  display: grid;
  gap: var(--s3);
}

ul:not(:empty) + details {
  margin-top: var(--s3);
}

summary {
  display: flex;
  gap: 10px;
  border-radius: var(--r-xs);
  font-weight: 500;
  line-height: 1.4;
  list-style: none;
  cursor: pointer;
}

summary::-webkit-details-marker {
  display: none;
}

summary:hover {
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}

summary > .tone {
  margin-top: 2px;
}

.expected {
  padding: var(--s3) 0 0 27px;
}
</style>
