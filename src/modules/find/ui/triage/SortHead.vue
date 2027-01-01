<script setup lang="ts">
/** Title of a column that sorts the table; a second click reverses the order */
import { computed } from 'vue';

import { Icon } from '../../../../sdk/components';

import type { Sort } from './table';

const props = defineProps<{ by: Sort['key']; label: string }>();
const sort = defineModel<Sort>({ required: true });

const on = computed(() => sort.value.key === props.by);
const order = computed(() => {
  if (!on.value) return undefined;
  if (props.by === 'promise') return 'other';
  // Best scores first, names from A to Z
  return (props.by === 'score') === sort.value.reversed ? 'ascending' : 'descending';
});
const toggle = () => (sort.value = { key: props.by, reversed: on.value && !sort.value.reversed });
</script>

<template>
  <th :aria-sort="order">
    <span class="head">
      <slot />
      <button type="button" class="th-sort" :class="{ active: on }" @click="toggle">
        {{ label }}<Icon v-if="on" :name="sort.reversed ? 'arrowUp' : 'arrowDown'" :size="14" />
      </button>
    </span>
  </th>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
