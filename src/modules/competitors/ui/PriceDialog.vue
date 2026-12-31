<script setup lang="ts">
/** Un prix vu ailleurs que chez un client : sur un devis, dans une publicité… */
import { computed, reactive } from 'vue';

import { FormDialog, UiField, UiSelect } from '../../../sdk/components';
import { api, parseEuros, toast, tr } from '../../../sdk/ui';

import {
  PRICE_UNIT_LABELS,
  PRICE_UNITS,
  type CompetitorDetail,
  type PriceUnit,
} from '../shared/competitors';

const props = defineProps<{ competitorId: number; name: string }>();
const emit = defineEmits<{ saved: [detail: CompetitorDetail]; close: [] }>();

const UNITS = PRICE_UNITS.map((unit) => ({ value: unit, label: PRICE_UNIT_LABELS[unit] }));
const form = reactive<{ amount: string; unit: PriceUnit; plan: string; note: string }>({
  amount: '',
  unit: 'per_month',
  plan: '',
  note: '',
});
/** Même saisie qu'un montant en euros, y compris pour une commission : « 12,5 ». Null : rien d'écrit, ou impossible */
const amount = computed(() => {
  const hundredths = parseEuros(form.amount);
  const max = form.unit === 'percent' ? 100 : 1_000_000;
  return hundredths !== null && hundredths <= max * 100 ? hundredths / 100 : null;
});

async function submit(): Promise<void> {
  const detail = await api.post<CompetitorDetail>(
    `/modules/competitors/${props.competitorId}/prices`,
    {
      amount: amount.value,
      unit: form.unit,
      plan: form.plan.trim() || null,
      note: form.note.trim() || null,
    },
  );
  toast(tr('Prix noté'));
  emit('saved', detail);
}
</script>

<template>
  <FormDialog
    :title="tr('Un prix de {name}', { name })"
    :hint="tr('Si c’est un client qui te le dit, note-le plutôt dans ses infos.')"
    :submit-label="tr('Noter le prix')"
    :disabled="amount === null"
    :submit="submit"
    @close="emit('close')"
  >
    <div class="fields">
      <UiField :label="tr('Montant')">
        <input
          v-model="form.amount"
          inputmode="decimal"
          autocomplete="off"
          placeholder="49"
          :aria-invalid="form.amount.trim() !== '' && amount === null"
        />
      </UiField>
      <UiField :label="tr('Unité')" group>
        <UiSelect v-model="form.unit" :options="UNITS" :aria-label="tr('Unité')" />
      </UiField>
    </div>
    <UiField :label="tr('Formule (facultatif)')">
      <input v-model="form.plan" maxlength="120" autocomplete="off" />
    </UiField>
    <UiField :label="tr('Vu où ? (facultatif)')">
      <input v-model="form.note" maxlength="2000" autocomplete="off" />
    </UiField>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>
