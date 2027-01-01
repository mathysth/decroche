<script setup lang="ts">
import { tr } from '../../../shared/i18n';
import Icon from '../Icon.vue';
import { invalidDiscount, type DiscountDraft } from './sale-lines';

defineProps<{ label: string }>();
const draft = defineModel<DiscountDraft>({ required: true });
const emit = defineEmits<{ remove: [] }>();
</script>

<template>
  <div class="discount-fields qdf" role="group" :aria-label="label">
    <select v-model="draft.type" :aria-label="tr('Discount type')">
      <option value="percent">{{ tr('Percentage (%)') }}</option>
      <option value="amount">{{ tr('Amount (€)') }}</option>
    </select>
    <input
      v-model="draft.value"
      type="text"
      inputmode="decimal"
      :aria-label="label"
      :aria-invalid="invalidDiscount(draft)"
      :placeholder="draft.type === 'percent' ? '10' : '50.00'"
    />
    <input
      v-model="draft.label"
      class="promotion"
      maxlength="120"
      :aria-label="tr('Promotion name')"
      :placeholder="tr('Promotion name')"
    />
    <button
      type="button"
      class="btn ghost icon sm"
      :aria-label="tr('Remove discount')"
      @click="emit('remove')"
    >
      <Icon name="x" :size="16" />
    </button>
    <textarea
      v-model="draft.description"
      class="discount-description"
      rows="2"
      maxlength="2000"
      :aria-label="tr('Discount or promotion details')"
      :placeholder="tr('Discount or promotion details')"
    ></textarea>
  </div>
</template>

<style scoped>
.discount-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s2);
  min-width: 0;
}
.discount-fields select {
  width: auto;
  min-width: 125px;
}
.discount-fields input:not(.promotion) {
  width: 92px;
}
.discount-fields .promotion {
  width: auto;
  flex: 1 1 150px;
}
.discount-fields .discount-description {
  flex: 1 1 100%;
  width: 100%;
  min-height: 3em;
}
</style>
