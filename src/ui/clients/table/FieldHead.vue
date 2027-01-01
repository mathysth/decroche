<script setup lang="ts">
/**
 * A product field's header: see only the clients where it is filled in, or those where it still has to be filled in.
 */
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import { productFieldKey } from '../../../shared/views';
import Icon from '../../components/Icon.vue';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import { filters, setFilters } from '../list';
import { filterByField, type Column, type Filling } from './columns';
import { showColumn } from './shown';

const props = defineProps<{ column: Column; filling: Filling }>();

const isOn = (filled: boolean) => {
  const { product, field } = props.filling;
  const key = productFieldKey({ productId: product.id, fieldId: field.id, filled });
  return filters.value.productFields.includes(key);
};
const items = computed<MenuItem[]>(() => [
  { key: 'filled', label: tr('Filled in'), on: isOn(true) },
  { key: 'empty', label: tr('To fill in'), on: isOn(false) },
  { key: 'hide', label: tr('Hide this column'), separated: true },
]);
const filtered = computed(() => items.value.some((item) => item.on));

function onSelect(key: string): void {
  if (key === 'hide') showColumn(props.column, false);
  else setFilters(filterByField(filters.value, props.filling, key === 'filled'));
}
</script>

<template>
  <UiMenu
    :items="items"
    :heading="filling.product.name"
    :aria-label="column.label"
    @select="onSelect"
  >
    <template #trigger="{ open, toggle }">
      <button
        type="button"
        class="th-sort"
        :class="{ active: filtered }"
        aria-haspopup="menu"
        :aria-expanded="open"
        :title="column.label"
        @click="toggle"
      >
        <span class="ellipsis">{{ column.label }}</span><Icon
          :name="filtered ? 'filter' : 'chevronDown'"
          :size="14"
        />
      </button>
    </template>
  </UiMenu>
</template>

<style scoped>
/* A field can have a long name: it gets truncated, its arrow stays */
.th-sort {
  min-width: 0;
}
</style>
