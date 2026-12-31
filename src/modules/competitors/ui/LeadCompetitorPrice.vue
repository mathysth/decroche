<script setup lang="ts">
/**
 * Ce que le prospect paie chez un de ses concurrents, même s'il n'achète jamais : le
 * dernier prix noté, ou le champ pour le saisir.
 */
import { computed, reactive, ref } from 'vue';

import { UiSelect } from '../../../sdk/components';
import { formatDate, formatPrice, tr } from '../../../sdk/ui';

import {
  PRICE_UNIT_LABELS,
  PRICE_UNITS,
  type LeadCompetitorPrice,
  type PriceUnit,
} from '../shared/competitors';

const props = defineProps<{
  name: string;
  last: LeadCompetitorPrice | undefined;
  /** Sans prix noté, le champ est déjà ouvert ; avec plusieurs concurrents, un bouton l'ouvre */
  startOpen: boolean;
  disabled?: boolean;
  save: (price: {
    amount: number;
    unit: PriceUnit;
    plan: string | null;
    note: string | null;
  }) => Promise<boolean>;
}>();

const opened = ref(false);
const editing = computed(() => opened.value || (!props.last && props.startOpen));
const form = reactive<{ amount: string; unit: PriceUnit; plan: string; note: string }>({
  amount: '',
  unit: 'per_month',
  plan: '',
  note: '',
});
const unitOptions = PRICE_UNITS.map((unit) => ({ value: unit, label: PRICE_UNIT_LABELS[unit] }));
const amount = computed(() => Number(form.amount.replace(',', '.')));

async function submit(): Promise<void> {
  if (!Number.isFinite(amount.value) || form.amount.trim() === '') return;
  const ok = await props.save({
    amount: amount.value,
    unit: form.unit,
    plan: form.plan.trim() || null,
    note: form.note.trim() || null,
  });
  if (ok) {
    Object.assign(form, { amount: '', plan: '', note: '' });
    opened.value = false;
  }
}
</script>

<template>
  <form v-if="editing" class="price-form" @submit.prevent="submit">
    <input
      v-model="form.amount"
      inputmode="decimal"
      :placeholder="tr('Il paie combien ?')"
      :aria-label="tr('Montant payé chez {name}', { name })"
      class="amount"
    />
    <span class="unit"
      ><UiSelect v-model="form.unit" :options="unitOptions" size="sm" :aria-label="tr('Unité')"
    /></span>
    <template v-if="form.amount.trim()">
      <input
        v-model="form.plan"
        maxlength="120"
        :placeholder="tr('Formule (facultatif)')"
        :aria-label="tr('Formule')"
        class="wide"
      />
      <input
        v-model="form.note"
        maxlength="2000"
        :placeholder="tr('Note (facultatif)')"
        :aria-label="tr('Note')"
        class="wide"
      />
      <button class="btn primary sm" type="submit" :disabled="disabled || !Number.isFinite(amount)">
        {{ tr('Enregistrer') }}
      </button>
    </template>
    <button v-if="opened" class="btn ghost sm" type="button" @click="opened = false">
      {{ tr('Annuler') }}
    </button>
  </form>
  <button
    v-else
    type="button"
    class="paid"
    :disabled="disabled"
    :title="last?.note ?? undefined"
    @click="opened = true"
  >
    <template v-if="last">
      <span>
        {{ tr('Paie') }} <b class="num">{{ formatPrice(last.amount, last.unit) }}</b>
        <template v-if="last.plan"> ({{ last.plan }})</template>
      </span>
      <span class="muted">{{ formatDate(last.observedAt) }}</span>
    </template>
    <span v-else class="link">{{ tr('Noter ce qu’il paie') }}</span>
  </button>
</template>

<style scoped>
.price-form {
  display: grid;
  flex: 1 1 200px;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px;
}

.wide {
  grid-column: 1 / -1;
}

.price-form input {
  height: var(--control-h-sm);
  font-size: var(--fs-14);
}

.price-form .btn {
  justify-self: start;
}

.paid {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  min-width: 0;
  overflow-wrap: anywhere;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--fs-14);
  text-align: left;
  cursor: pointer;
}

.paid:hover:not(:disabled) {
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
