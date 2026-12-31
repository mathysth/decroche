<script setup lang="ts">
/** Ce qu'on vend à un client : on coche un produit sur place, et ses champs deviennent « À remplir ». */
import { computed } from 'vue';

import { tr } from '../../../shared/i18n';
import { salesPlanText } from '../../../shared/sales';
import type { LeadSummary } from '../../../shared/types';
import UiMenu, { type MenuItem } from '../../components/ui/UiMenu.vue';
import { products } from '../../products';
import { setProduct } from './fill';

const props = defineProps<{ lead: LeadSummary }>();

const sold = computed(() => props.lead.salesPlan?.productIds ?? []);
const text = computed(() => salesPlanText({ productIds: sold.value }, products.value));
const items = computed<MenuItem[]>(() =>
  products.value
    // Archivé, un produit n'est plus proposé qu'à ceux qui l'ont déjà
    .filter(({ id, archived }) => !archived || sold.value.includes(id))
    .map(({ id, name }) => ({ key: String(id), label: name, on: sold.value.includes(id) })),
);
function onSelect(key: string): void {
  const product = products.value.find(({ id }) => String(id) === key)!;
  setProduct(props.lead, product, !sold.value.includes(product.id));
}
</script>

<template>
  <td class="plan" @click.stop>
    <UiMenu
      v-if="items.length"
      :items="items"
      :aria-label="tr('À lui vendre')"
      class="whole"
      @select="onSelect"
    >
      <template #trigger="{ open, toggle }">
        <button
          type="button"
          class="ellipsis"
          :class="{ empty: !text }"
          aria-haspopup="menu"
          :aria-expanded="open"
          :title="text || undefined"
          @click="toggle"
        >
          {{ text || tr('Choisir') }}
        </button>
      </template>
    </UiMenu>
  </td>
</template>

<style scoped>
.plan :deep(.whole) {
  display: flex;
}

button {
  flex: 1;
  padding: 6px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

/* Rien à lui vendre pour l'instant : la cellule reste vide tant qu'on n'est pas dessus */
.empty {
  color: var(--muted);
  opacity: 0;
}

.plan:hover .empty,
.empty:is(:focus-visible, [aria-expanded='true']) {
  opacity: 1;
}

@media (hover: none) {
  .empty {
    opacity: 1;
  }
}
</style>
