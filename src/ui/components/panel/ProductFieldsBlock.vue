<script setup lang="ts">
/** Champs des produits à lui vendre, choisis dans la page Produits ; chacun s'enregistre en le quittant */
import { computed, reactive, watch } from 'vue';

import type { ProductField } from '../../../shared/sales';
import { safeUrl } from '../../../shared/safe-url';
import type { LeadDetail } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { api } from '../../api';
import { products } from '../../products';
import Icon from '../Icon.vue';
import UiField from '../UiField.vue';
import { useLead } from './context';

const { id, lead, act } = useLead();

const plan = computed(() => lead.value?.salesPlan ?? null);
const groups = computed(() =>
  (plan.value?.productIds ?? []).flatMap((productId) => {
    const product = products.value.find((item) => item.id === productId);
    return product?.fields.length ? [product] : [];
  }),
);
const savedValue = (field: ProductField) => plan.value?.values?.[field.id] ?? '';

const drafts = reactive<Record<string, string>>({});
// Seul un champ changé sur le serveur est repris : un enregistrement n'efface pas la saisie en cours dans un autre
watch(
  () => ({ ...plan.value?.values }),
  (next, previous = {}) => {
    for (const key of new Set([...Object.keys(next), ...Object.keys(previous)]))
      if (next[key] !== previous[key]) drafts[key] = next[key] ?? '';
  },
  { immediate: true },
);

function save(field: ProductField): void {
  const value = (drafts[field.id] ?? '').trim();
  if (!plan.value || value === savedValue(field)) return;
  const body = { productIds: plan.value.productIds, values: { [field.id]: value } };
  void act(
    'sales-plan',
    () => api.put<LeadDetail>(`/leads/${id.value}/sales-plan`, body),
    tr('« {label} » enregistré', { label: field.label }),
  );
}
</script>

<template>
  <div v-if="groups.length" class="product-fields">
    <div v-for="product in groups" :key="product.id" role="group" :aria-label="product.name">
      <UiField
        v-for="field in product.fields"
        :key="field.id"
        :label="
          groups.length > 1
            ? tr('{product} : {field}', { product: product.name, field: field.label })
            : field.label
        "
      >
        <span class="control">
          <input
            v-model="drafts[field.id]"
            type="text"
            :inputmode="field.type === 'link' ? 'url' : undefined"
            maxlength="2000"
            autocomplete="off"
            :placeholder="field.type === 'link' ? 'https://…' : tr('À remplir')"
            @change="save(field)"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          />
          <a
            v-if="field.type === 'link' && safeUrl(savedValue(field))"
            class="btn icon"
            :href="safeUrl(savedValue(field)) ?? undefined"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="tr('Ouvrir {label}', { label: field.label })"
            :title="tr('Ouvrir')"
            ><Icon name="external" :size="16"
          /></a>
        </span>
      </UiField>
    </div>
  </div>
</template>

<style scoped>
.product-fields,
.product-fields > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}

.control {
  display: flex;
  min-width: 0;
  gap: 6px;
}

.control input {
  flex: 1;
  min-width: 0;
}

.control .btn {
  flex: none;
}
</style>
