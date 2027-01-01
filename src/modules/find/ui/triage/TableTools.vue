<script setup lang="ts">
/** Above the table: what you're looking at, and a name to search for */
import { tr } from '../../../../sdk/ui';
import PickAll from './PickAll.vue';
import type { Table } from './table';

const props = defineProps<{ table: Table }>();
const { filter, filters, words } = props.table;
</script>

<template>
  <div class="tools">
    <div class="chips line" role="group" :aria-label="tr('Filter places')">
      <RouterLink
        v-for="choice in filters"
        :key="choice.key"
        class="chip sm"
        :to="{ query: { view: 'all', filter: choice.key === 'all' ? undefined : choice.key } }"
        :aria-current="choice.key === filter ? 'true' : undefined"
        replace
        >{{ choice.label }}<span class="count">{{ choice.count }}</span></RouterLink
      >
    </div>
    <PickAll class="all" :table="table" :label="tr('Everything')" />
    <input
      v-model="words"
      type="search"
      :aria-label="tr('Search for a place')"
      :placeholder="tr('A name, a city…')"
    />
  </div>
</template>

<style scoped>
.tools {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px var(--s4);
  padding: 14px 28px;
}

.chips {
  flex: 1;
  min-width: 0;
}

input {
  flex: 0 1 220px;
}

.tools > .all {
  display: none;
}

@media (max-width: 860px) {
  .tools {
    padding: 12px 16px;
  }

  .chips {
    flex-basis: 100%;
  }

  .tools > .all {
    display: inline-flex;
    font-weight: 500;
  }

  input {
    flex: 1;
  }
}
</style>
