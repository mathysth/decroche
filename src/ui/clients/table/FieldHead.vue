<script setup lang="ts">
/** L'en-tête d'un champ de produit : ne voir que les clients où il est rempli, ou ceux où il reste à remplir. */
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
  { key: 'filled', label: tr('Rempli'), on: isOn(true) },
  { key: 'empty', label: tr('À remplir'), on: isOn(false) },
  { key: 'hide', label: tr('Masquer la colonne'), separated: true },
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
/* Un champ peut avoir un long nom : il se coupe, sa flèche reste */
.th-sort {
  min-width: 0;
}
</style>
