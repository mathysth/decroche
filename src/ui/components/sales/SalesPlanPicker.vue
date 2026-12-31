<script setup lang="ts">
/** « À lui vendre » : produits du catalogue, sur un candidat comme sur un prospect */
import { computed, ref } from 'vue';

import type { SalesPlan } from '../../../shared/sales';
import { activeProducts, productPriceText, products } from '../../products';
import { isAdmin } from '../../session';
import RemovableChip from '../RemovableChip.vue';
import UiSelect from '../ui/UiSelect.vue';
import ProductDialog from './ProductDialog.vue';
import { tr } from '../../../shared/i18n';

const props = defineProps<{ plan: SalesPlan | null; disabled?: boolean }>();
const emit = defineEmits<{ change: [plan: SalesPlan] }>();

const NEW = -1;
const productIds = computed(() => props.plan?.productIds ?? []);
const linked = computed(() =>
  productIds.value.flatMap((id) => products.value.find((product) => product.id === id) ?? []),
);
const options = computed(() => [
  ...activeProducts.value
    .filter((product) => !productIds.value.includes(product.id))
    .map((product) => ({
      value: product.id,
      label: product.name,
      hint: productPriceText(product),
    })),
  ...(isAdmin.value ? [{ value: NEW, label: tr('Nouveau produit') }] : []),
]);

function save(ids: number[]): void {
  emit('change', { productIds: ids });
}

const creating = ref(false);
function choose(id: number): void {
  if (id === NEW) creating.value = true;
  else save([...productIds.value, id]);
}
function created(id: number): void {
  creating.value = false;
  save([...productIds.value, id]);
}
</script>

<template>
  <div class="plan" role="group" :aria-label="tr('À lui vendre')">
    <span class="label">{{ tr('À lui vendre') }}</span>
    <RemovableChip
      v-for="product in linked"
      :key="product.id"
      :name="product.name"
      :title="product.description ?? undefined"
      :disabled="disabled"
      @remove="save(productIds.filter((id) => id !== product.id))"
    >
      <span class="product">
        <span>{{ product.name }}</span>
        <span v-if="product.priceMinCents !== null" class="price num">
          {{ productPriceText(product) }}
        </span>
      </span>
    </RemovableChip>
    <UiSelect
      v-if="options.length"
      :model-value="null"
      :options="options"
      variant="pill"
      size="sm"
      :placeholder="linked.length ? tr('Ajouter') : tr('Choisir un produit')"
      :aria-label="tr('Ajouter un produit à lui vendre')"
      :disabled="disabled"
      @change="choose"
    />
    <ProductDialog v-if="creating" :product="null" @saved="created" @close="creating = false" />
  </div>
</template>

<style scoped>
.plan {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.label {
  flex: 1 0 100%;
  color: var(--muted);
  font-size: var(--fs-13);
}

.product {
  display: flex;
  flex-wrap: wrap;
  gap: 0 5px;
  min-width: 0;
  padding-block: 4px;
  white-space: normal;
  overflow-wrap: anywhere;
}

.price {
  color: var(--muted);
  font-weight: 400;
}
</style>
